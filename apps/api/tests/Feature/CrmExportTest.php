<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\CustomFieldDefinition;
use App\Models\Lead;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmExportTest extends TestCase
{
    use RefreshDatabase;

    /** @return list<list<string>> */
    private function rows(string $csv): array
    {
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);

        return array_map(fn ($line) => str_getcsv($line, ',', '"', ''), preg_split('/\r\n/', trim(substr($csv, 3))));
    }

    public function test_leads_export_follows_the_list_filters_and_reimports_cleanly(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $other = $this->makeTenant('globex');
        (new CustomFieldDefinition)->forceFill(['tenant_id' => $tenant->id, 'entity' => 'lead', 'key' => 'region', 'label' => 'Region', 'type' => 'text'])->save();
        Lead::factory()->create([
            'tenant_id' => $tenant->id, 'name' => 'Priya Shah', 'email' => 'priya@shah.test', 'phone' => '+91 98200 11111',
            'company' => '=HYPERLINK("http://x")', 'status' => 'QUALIFIED', 'value_cents' => 125005, 'currency' => 'INR',
            'tags' => ['vip', 'north'], 'custom_fields' => ['region' => 'West'],
        ]);
        Lead::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Ravi Kumar', 'status' => 'NEW', 'value_cents' => null]);
        Lead::factory()->create(['tenant_id' => $other->id, 'name' => 'Not Mine', 'status' => 'QUALIFIED']);
        $this->actingInTenant($admin, $tenant);

        $response = $this->get('/api/v1/crm/leads/export?status=qualified')->assertOk();
        $this->assertStringContainsString('attachment; filename="leads-', $response->headers->get('Content-Disposition'));
        $rows = $this->rows($response->getContent());
        $this->assertSame(['Name', 'Company', 'Title', 'Email', 'Phone', 'Status', 'Source', 'Owner', 'Score', 'Value', 'Currency', 'Tags', 'Created', 'Region'], $rows[0]);
        $this->assertCount(2, $rows); // header + Priya only
        $priya = array_combine($rows[0], $rows[1]);
        $this->assertSame("'=HYPERLINK(\"http://x\")", $priya['Company']); // won't run as a formula
        $this->assertSame('+91 98200 11111', $priya['Phone']);              // a phone number is left as is
        $this->assertSame(['Qualified', '1250.05', 'INR', 'vip; north', 'West'], [$priya['Status'], $priya['Value'], $priya['Currency'], $priya['Tags'], $priya['Region']]);
        $this->assertDatabaseHas('audit_logs', ['entity' => 'crm.lead', 'action' => 'EXPORT']);

        // The export's headers are understood by the import as they are.
        $all = $this->get('/api/v1/crm/leads/export')->getContent();
        $this->assertCount(3, $this->rows($all));
        $mapping = $this->postJson('/api/v1/crm/leads/import/preview', ['content' => $all])->json('data.mapping');
        $fields = array_column($mapping, 'field', 'column');
        $this->assertSame(['name', 'company', 'title', 'email', 'phone', 'status', 'source', 'ownerName', 'score', 'value', 'currency', 'tags', null, null], array_values($fields));
    }

    public function test_companies_export_and_its_permission(): void
    {
        $tenant = $this->makeTenant();
        Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Acme', 'industry' => 'Software', 'annual_revenue_cents' => 5, 'currency' => 'USD']);
        Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Globex', 'industry' => 'Energy']);
        $this->actingInTenant($this->makeMember($tenant, 'admin'), $tenant);

        $rows = $this->rows($this->get('/api/v1/crm/companies/export?industry=Software')->assertOk()->getContent());
        $this->assertCount(2, $rows);
        $acme = array_combine($rows[0], $rows[1]);
        $this->assertSame(['Acme', '0.05', 'USD'], [$acme['Name'], $acme['Annual revenue'], $acme['Currency']]);

        $member = $this->makeMember($tenant, 'member'); // can read companies, cannot export them
        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/crm/companies/export')->assertForbidden();
        $this->getJson('/api/v1/crm/companies')->assertOk();
    }
}
