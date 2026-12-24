<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Contact;
use App\Models\Lead;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmImportTest extends TestCase
{
    use RefreshDatabase;

    private const LEADS_CSV = "\xEF\xBB\xBFFull Name,E-mail,Company Name,Lead Status,Deal Value,Currency,Tags\n"
        ."Priya Shah,priya@shah.test,Shah Traders,Qualified,\"1,250.50\",inr,vip; north\n"
        ."Ravi Kumar,RAVI@kumar.test,Kumar & Sons,new,,,\n"
        ."Ravi Kumar,RAVI@kumar.test,Kumar & Sons,new,,,\n" // exact repeat: dropped
        ."\n"
        .",nobody@x.test,No Name Ltd,,,,\n"               // no name
        ."Bad Email,not-an-email,,,abc,USD,\n"           // two bad cells
        ."Anita Rao,anita@rao.test,\"Rao, Iyer & Co\",Converted,,,\n" // CONVERTED is not importable
        ."Meera Nair,priya@shah.test,Nair Pvt,,,,\n";    // same email as row 2 in this file

    public function test_preview_guesses_the_mapping_and_the_dry_run_matches_the_commit(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $existing = Lead::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Old Ravi', 'email' => 'ravi@kumar.test', 'company' => 'Old Co']);
        $this->actingInTenant($admin, $tenant);

        $preview = $this->postJson('/api/v1/crm/leads/import/preview', ['content' => self::LEADS_CSV, 'filename' => 'leads.csv'])
            ->assertOk()
            ->assertJsonPath('data.totalRows', 6)
            ->assertJsonPath('data.duplicatesInFile', 1)
            ->assertJsonPath('data.remembered', false)
            ->assertJsonPath('data.dedupeField', 'Email')
            ->assertJsonPath('data.sample.0.Full Name', 'Priya Shah');
        $mapping = $preview->json('data.mapping');
        $this->assertSame(
            ['Full Name' => 'name', 'E-mail' => 'email', 'Company Name' => 'company', 'Lead Status' => 'status', 'Deal Value' => 'value', 'Currency' => 'currency', 'Tags' => 'tags'],
            array_column($mapping, 'field', 'column'),
        );

        $body = ['content' => self::LEADS_CSV, 'filename' => 'leads.csv', 'mapping' => $mapping, 'dedupe' => 'skip'];
        $dry = $this->postJson('/api/v1/crm/leads/import/validate', $body)->assertOk()
            ->json('data');
        $this->assertSame(['total' => 6, 'created' => 1, 'updated' => 0, 'skipped' => 2, 'invalid' => 3], array_intersect_key($dry, array_flip(['total', 'created', 'updated', 'skipped', 'invalid'])));
        $this->assertSame(1, Lead::count()); // nothing written yet
        $lines = array_unique(array_column($dry['errors'], 'line'));
        $this->assertSame([6, 7, 8], array_values($lines));
        $this->assertContains('Value', array_column($dry['errors'], 'field'));
        $this->assertContains('Email', array_column($dry['errors'], 'field'));

        $done = $this->postJson('/api/v1/crm/leads/import/commit', $body)->assertOk()->json('data');
        $this->assertSame([1, 0, 2, 3], [$done['created'], $done['updated'], $done['skipped'], $done['invalid']]);
        $priya = Lead::where('email', 'priya@shah.test')->sole();
        $this->assertSame('QUALIFIED', $priya->status);
        $this->assertSame(125050, $priya->value_cents);
        $this->assertSame('INR', $priya->currency);
        $this->assertSame(['vip', 'north'], $priya->tags);
        $this->assertSame($admin->id, $priya->created_by);
        $this->assertSame('Old Co', $existing->refresh()->company); // skipped, untouched
        $this->assertDatabaseHas('import_jobs', ['id' => $done['jobId'], 'entity' => 'lead', 'created_count' => 1, 'failed_count' => 3]);
        $this->assertDatabaseHas('audit_logs', ['entity' => 'crm.lead', 'action' => 'IMPORT']);

        // Re-running with "update" changes the matches and creates nothing new.
        $again = $this->postJson('/api/v1/crm/leads/import/commit', ['dedupe' => 'update'] + $body)->assertOk()->json('data');
        $this->assertSame([0, 3], [$again['created'], $again['updated']]);
        $this->assertSame('Kumar & Sons', $existing->refresh()->company);
        $this->assertSame('Nair Pvt', $priya->refresh()->company); // the last row with that email wins
        $this->assertSame(2, Lead::count());

        // The next preview reuses the mapping, and the history lists both runs.
        $this->postJson('/api/v1/crm/leads/import/preview', ['content' => "Name,Mail\nA,a@a.test\n"])
            ->assertJsonPath('data.remembered', false)
            ->assertJsonPath('data.mapping.1.field', 'email');
        $this->postJson('/api/v1/crm/leads/import/preview', ['content' => "Full Name,Deal Value\nA,1\n"])
            ->assertJsonPath('data.remembered', true);
        $this->getJson('/api/v1/crm/leads/import/jobs')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.updated', 3)->assertJsonPath('data.0.author.id', $admin->id);
        $this->getJson("/api/v1/crm/leads/import/jobs/{$done['jobId']}")->assertOk()->assertJsonCount(4, 'data.errors');
    }

    public function test_mapping_and_file_problems_are_refused(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant, 'admin'), $tenant);
        $csv = "Name;Email;Notes\nAcme;a@acme.test;x\n"; // semicolons are sniffed

        $this->postJson('/api/v1/crm/companies/import/preview', ['content' => "Name,Email\n"])
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'content');
        $this->postJson('/api/v1/crm/companies/import/preview', ['content' => $csv])
            ->assertOk()->assertJsonPath('data.headers', ['Name', 'Email', 'Notes']);

        $base = ['content' => $csv, 'dedupe' => 'skip'];
        $this->postJson('/api/v1/crm/companies/import/validate', $base + ['mapping' => [['column' => 'Email', 'field' => 'domain']]])
            ->assertUnprocessable()->assertJsonPath('errors.0.message', 'Map a column to Name.');
        $this->postJson('/api/v1/crm/companies/import/validate', $base + ['mapping' => [['column' => 'Name', 'field' => 'name'], ['column' => 'Notes', 'field' => 'name']]])
            ->assertUnprocessable()->assertJsonPath('errors.0.message', 'Name is mapped from two columns. Pick one.');
        $this->postJson('/api/v1/crm/companies/import/validate', $base + ['mapping' => [['column' => 'Nope', 'field' => 'name']]])
            ->assertUnprocessable();
        $this->postJson('/api/v1/crm/companies/import/validate', $base + ['mapping' => [['column' => 'Name', 'field' => 'tenant_id']]])
            ->assertUnprocessable();
        $this->postJson('/api/v1/crm/companies/import/validate', ['content' => $csv, 'dedupe' => 'merge', 'mapping' => [['column' => 'Name', 'field' => 'name']]])
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'dedupe');

        $this->assertSame(0, Company::count());
    }

    public function test_contacts_and_companies_dedupe_on_their_own_keys_within_the_tenant(): void
    {
        $tenant = $this->makeTenant();
        $other = $this->makeTenant('globex');
        Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Acme Corp', 'industry' => 'Old']);
        Company::factory()->create(['tenant_id' => $other->id, 'name' => 'Globex']);
        Contact::factory()->create(['tenant_id' => $other->id, 'email' => 'jo@globex.test']);
        $this->actingInTenant($this->makeMember($tenant, 'admin'), $tenant);

        $companies = "Company,Industry,Revenue,Currency\nacme corp,Software,,\nGlobex,Energy,\"2,000,000\",USD\n";
        $mapping = $this->postJson('/api/v1/crm/companies/import/preview', ['content' => $companies])->json('data.mapping');
        $this->assertSame(['name', 'industry', 'annualRevenue', 'currency'], array_column($mapping, 'field'));
        $result = $this->postJson('/api/v1/crm/companies/import/commit', ['content' => $companies, 'mapping' => $mapping, 'dedupe' => 'update'])->json('data');
        $this->assertSame([1, 1], [$result['created'], $result['updated']]); // the other tenant's Globex isn't a match
        $this->assertSame('Software', Company::where('name', 'Acme Corp')->sole()->industry);
        $this->assertSame(200000000, Company::where('name', 'Globex')->sole()->annual_revenue_cents);

        $contacts = "First Name,Surname,Email\nJo,Bloggs,jo@globex.test\n,,solo@x.test\n";
        $mapping = $this->postJson('/api/v1/crm/contacts/import/preview', ['content' => $contacts])->json('data.mapping');
        $this->assertSame(['firstName', 'lastName', 'email'], array_column($mapping, 'field'));
        $result = $this->postJson('/api/v1/crm/contacts/import/commit', ['content' => $contacts, 'mapping' => $mapping, 'dedupe' => 'skip'])->json('data');
        $this->assertSame([1, 0, 1], [$result['created'], $result['skipped'], $result['invalid']]);
        $this->assertSame('Jo Bloggs', Contact::where('email', 'jo@globex.test')->sole()->name);
    }

    public function test_import_needs_its_own_permission(): void
    {
        $tenant = $this->makeTenant();
        $member = $this->makeMember($tenant, 'member'); // can create leads, cannot import
        $this->actingInTenant($member, $tenant);

        $this->postJson('/api/v1/crm/leads/import/preview', ['content' => "Name\nA\n"])->assertForbidden();
        $this->getJson('/api/v1/crm/leads/import/jobs')->assertForbidden();
        $this->postJson('/api/v1/crm/leads', ['name' => 'Still fine'])->assertCreated();
    }
}
