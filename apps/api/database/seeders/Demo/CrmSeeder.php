<?php

namespace Database\Seeders\Demo;

use App\Models\Company;
use App\Models\Contact;
use App\Models\CrmActivity;
use App\Models\CustomFieldDefinition;
use App\Models\Lead;
use Illuminate\Database\Seeder;

/** Custom fields, companies, contacts, leads and their activity history. */
class CrmSeeder extends Seeder
{
    /** key => name, industry, size, location, status, annual revenue, owner, tags, region, contact[first, last, title] */
    private const COMPANIES = [
        'northwind' => ['Northwind Retail', 'Retail', '201-500', 'Mumbai', 'CUSTOMER', 4_500_000_00, 'priya', ['retail', 'priority'], 'west', ['Anita', 'Desai', 'Operations Director']],
        'bluepeak' => ['Bluepeak Logistics', 'Logistics', '51-200', 'Delhi', 'CUSTOMER', 1_800_000_00, 'arjun', ['logistics'], 'north', ['Karan', 'Malhotra', 'IT Manager']],
        'greenleaf' => ['Greenleaf Organics', 'Food & Beverage', '11-50', 'Pune', 'PROSPECT', 600_000_00, 'arjun', ['food'], 'west', ['Ritu', 'Joshi', 'Founder']],
        'cobalt' => ['Cobalt Finance', 'Financial Services', '501-1000', 'Bengaluru', 'PROSPECT', 9_200_000_00, 'priya', ['finance', 'enterprise'], 'south', ['Suresh', 'Nair', 'Head of Digital']],
        'sunrise' => ['Sunrise Clinics', 'Healthcare', '51-200', 'Chennai', 'CUSTOMER', 2_100_000_00, 'arjun', ['healthcare'], 'south', ['Lakshmi', 'Menon', 'Administrator']],
        'orbit' => ['Orbit Media', 'Media', '11-50', 'Hyderabad', 'PARTNER', 900_000_00, 'priya', ['partner'], 'south', ['Dev', 'Kapoor', 'Creative Director']],
        'ironworks' => ['Ironworks Manufacturing', 'Manufacturing', '201-500', 'Ahmedabad', 'CHURNED', 3_300_000_00, 'arjun', ['manufacturing'], 'west', ['Farhan', 'Sheikh', 'Plant Manager']],
        'maple' => ['Maple Education', 'Education', '51-200', 'Kolkata', 'PROSPECT', 750_000_00, 'arjun', ['education'], 'east', ['Tanya', 'Bose', 'Programme Head']],
    ];

    /** name, company, title, status, source, score, value, owner, created (days ago), activity (days ago) */
    private const LEADS = [
        ['Ishaan Patel', 'Riverside Hotels', 'General Manager', 'NEW', 'web', 45, 12_000_00, 'arjun', 2, null],
        ['Nisha Reddy', 'Vertex Labs', 'COO', 'NEW', 'referral', 62, 28_000_00, 'arjun', 4, null],
        ['Amit Saxena', 'Pinecone Foods', 'Purchase Head', 'CONTACTED', 'event', 55, 18_500_00, 'arjun', 9, 3],
        ['Zoya Ahmed', 'Harbour Shipping', 'IT Lead', 'CONTACTED', 'outbound', 48, 22_000_00, 'priya', 14, 5],
        ['Rahul Bhatia', 'Skyline Realty', 'Director', 'QUALIFIED', 'web', 78, 54_000_00, 'priya', 18, 2],
        ['Pooja Kulkarni', 'Fern & Co', 'Owner', 'QUALIFIED', 'referral', 81, 16_000_00, 'arjun', 25, 6],
        ['George Thomas', 'Coastal Tours', 'Marketing Head', 'UNQUALIFIED', 'web', 18, 5_000_00, 'arjun', 33, 20],
        ['Simran Gill', 'Brightway Schools', 'Principal', 'NEW', 'partner', 50, 14_000_00, 'priya', 1, null],
    ];

    public function run(DemoWorld $world): void
    {
        $owner = $world->id('owner');

        CustomFieldDefinition::create([
            'entity' => 'company', 'key' => 'region', 'label' => 'Region', 'type' => 'select', 'sort_order' => 10,
            'options' => [['value' => 'north', 'label' => 'North'], ['value' => 'south', 'label' => 'South'], ['value' => 'east', 'label' => 'East'], ['value' => 'west', 'label' => 'West']],
        ]);
        CustomFieldDefinition::create([
            'entity' => 'lead', 'key' => 'budget_confirmed', 'label' => 'Budget confirmed', 'type' => 'boolean', 'sort_order' => 10,
            'help_text' => 'Has the customer confirmed they have a budget?',
        ]);

        $age = 200;
        foreach (self::COMPANIES as $key => [$name, $industry, $size, $location, $status, $revenue, $who, $tags, $region, [$first, $last, $title]]) {
            $domain = str_replace(' ', '', strtolower($name)).'.test';
            $company = Company::create([
                'name' => $name, 'domain' => $domain, 'website' => "https://{$domain}", 'industry' => $industry, 'size' => $size, 'location' => $location,
                'owner_name' => $world->name($who), 'status' => $status, 'annual_revenue_cents' => $revenue, 'currency' => 'USD', 'tags' => $tags,
                'custom_fields' => ['region' => $region], 'created_by' => $owner, 'created_at' => $world->at(-$age),
            ]);
            $world->companies[$key] = $company;
            $world->contacts[$key] = Contact::create([
                'first_name' => $first, 'last_name' => $last, 'email' => strtolower($first)."@{$domain}", 'title' => $title, 'company' => $name, 'company_id' => $company->id,
                'owner_name' => $world->name($who), 'status' => $status === 'CHURNED' ? 'INACTIVE' : 'ACTIVE', 'tags' => ['decision-maker'],
                'created_by' => $owner, 'created_at' => $world->at(-$age, 11),
            ]);
            $age -= 20;
        }
        foreach ([['northwind', 'Jay', 'Pillai', 'Store Systems Lead'], ['bluepeak', 'Mona', 'Sethi', 'Finance Controller'], ['cobalt', 'Harsh', 'Vardhan', 'Procurement']] as [$key, $first, $last, $title]) {
            $company = $world->companies[$key];
            Contact::create([
                'first_name' => $first, 'last_name' => $last, 'email' => strtolower($first)."@{$company->domain}", 'title' => $title, 'company' => $company->name,
                'company_id' => $company->id, 'owner_name' => $company->owner_name, 'created_by' => $owner, 'created_at' => $world->at(-40),
            ]);
        }

        $leads = [];
        foreach (self::LEADS as [$name, $company, $title, $status, $source, $score, $value, $who, $created, $active]) {
            $leads[$name] = Lead::create([
                'name' => $name, 'company' => $company, 'title' => $title, 'status' => $status, 'source' => $source, 'score' => $score,
                'email' => strtolower(explode(' ', $name)[0]).'@'.preg_replace('/[^a-z]/', '', strtolower($company)).'.test',
                'value_cents' => $value, 'currency' => 'USD', 'owner_name' => $world->name($who), 'tags' => [$source],
                'custom_fields' => $status === 'QUALIFIED' ? ['budget_confirmed' => true] : null, 'created_by' => $world->id($who),
                'created_at' => $world->at(-$created), 'last_activity_at' => $active === null ? null : $world->at(-$active),
            ]);
        }

        // type, subject, detail, direction, related, who, day offset (positive = scheduled follow-up)
        $activities = [
            ['call', 'Introductory call', 'Interested in a stock dashboard for all stores.', 'outbound', ['lead', $leads['Rahul Bhatia']], 'priya', -2],
            ['email', 'Sent the product overview', null, 'outbound', ['lead', $leads['Amit Saxena']], 'arjun', -3],
            ['email', 'Asked for references', 'Wants to speak to an existing logistics customer.', 'inbound', ['lead', $leads['Zoya Ahmed']], 'priya', -5],
            ['meeting', 'Quarterly review', 'Happy with the portal. Asked about a mobile app.', null, ['company', $world->companies['northwind']], 'priya', -8],
            ['note', 'Contract is due for renewal next quarter', null, null, ['company', $world->companies['bluepeak']], 'arjun', -12],
            ['call', 'Follow-up on the security questionnaire', null, 'outbound', ['contact', $world->contacts['cobalt']], 'priya', -4],
            ['call', 'Call back about pricing', null, 'outbound', ['lead', $leads['Pooja Kulkarni']], 'arjun', 1],
            ['meeting', 'Proposal walkthrough', 'Bring the revised estimate.', null, ['contact', $world->contacts['greenleaf']], 'arjun', 3],
            ['task', 'Send the case study', null, null, ['company', $world->companies['maple']], 'owner', 2],
        ];
        foreach ($activities as [$type, $subject, $detail, $direction, [$relatedType, $related], $who, $offset]) {
            $done = $offset < 0;
            CrmActivity::create([
                'type' => $type, 'subject' => $subject, 'detail' => $detail, 'direction' => $direction, 'status' => $done ? 'done' : 'scheduled',
                'related_type' => $relatedType, 'related_id' => $related->id, 'related_name' => $related->name,
                'due_at' => $done ? null : $world->at($offset, 11), 'completed_at' => $done ? $world->at($offset, 15) : null,
                'owner_id' => $world->id($who), 'created_by' => $world->id($who), 'created_at' => $done ? $world->at($offset, 15) : now(),
            ]);
            if ($done) {
                $related->forceFill(['last_activity_at' => $world->at($offset, 15)])->save();
            }
        }
    }
}
