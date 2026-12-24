<?php

namespace Database\Seeders\Demo;

use App\Models\Department;
use App\Models\Employee;
use App\Models\EmployeeFeedback;
use App\Models\EmployeeSkill;
use App\Models\EmployeeTimelineEvent;
use App\Models\User;
use App\Tenancy\TenantProvisioner;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/** Departments, colleagues (user + employee record), skills and feedback. */
class PeopleSeeder extends Seeder
{
    /** key => first, last, title, department, manager, role, location, type, allocation %, billable, joined (days ago), skills */
    private const PEOPLE = [
        'priya' => ['Priya', 'Sharma', 'Head of Sales', 'Sales', 'owner', 'admin', 'Mumbai', 'FULL_TIME', 80, false, 1100, ['Negotiation' => 5, 'CRM' => 4, 'Forecasting' => 4]],
        'arjun' => ['Arjun', 'Mehta', 'Account Executive', 'Sales', 'priya', 'member', 'Mumbai', 'FULL_TIME', 90, false, 540, ['Negotiation' => 3, 'CRM' => 4, 'Presentations' => 3]],
        'neha' => ['Neha', 'Verma', 'Engineering Manager', 'Engineering', 'owner', 'admin', 'Bengaluru', 'FULL_TIME', 75, true, 950, ['Laravel' => 5, 'Architecture' => 4, 'Mentoring' => 4]],
        'rohan' => ['Rohan', 'Gupta', 'Full-stack Developer', 'Engineering', 'neha', 'member', 'Bengaluru', 'FULL_TIME', 100, true, 420, ['Laravel' => 4, 'React' => 4, 'MySQL' => 3]],
        'sara' => ['Sara', 'Khan', 'Product Designer', 'Design', 'neha', 'member', 'Pune', 'PART_TIME', 60, true, 300, ['Figma' => 5, 'Prototyping' => 4, 'Accessibility' => 3]],
        'vikram' => ['Vikram', 'Rao', 'Support Lead', 'Support', 'owner', 'admin', 'Hyderabad', 'FULL_TIME', 85, false, 700, ['Troubleshooting' => 5, 'Writing' => 4]],
        'meera' => ['Meera', 'Iyer', 'HR Manager', 'People', 'owner', 'admin', 'Chennai', 'FULL_TIME', 70, false, 820, ['Recruiting' => 5, 'Payroll' => 4]],
    ];

    public function run(DemoWorld $world, TenantProvisioner $provisioner): void
    {
        foreach (['Leadership', 'Sales', 'Engineering', 'Design', 'Support', 'People'] as $i => $name) {
            $world->departments[$name] = Department::create(['name' => $name, 'sort_order' => ($i + 1) * 10]);
        }

        $owner = $world->users['owner'];
        [$first, $last] = array_pad(explode(' ', $owner->name, 2), 2, null);
        $world->employees['owner'] = Employee::create([
            'user_id' => $owner->id, 'first_name' => $first, 'last_name' => $last, 'name' => $owner->name, 'email' => $owner->email,
            'title' => 'Managing Director', 'department_id' => $world->departments['Leadership']->id, 'location' => 'Mumbai',
            'allocation_pct' => 50, 'billable' => false, 'joined_at' => $world->day(-1500), 'created_by' => $owner->id,
        ]);

        foreach (self::PEOPLE as $key => [$first, $last, $title, $department, $manager, $role, $location, $type, $allocation, $billable, $daysAgo, $skills]) {
            // A random password nobody knows: these accounts exist to own records,
            // not to sign in with. The slug keeps the address unique per workspace.
            $user = User::firstOrCreate(
                ['email' => strtolower($first).'@'.$world->tenant->slug.'.demo.test'],
                ['name' => "{$first} {$last}", 'password' => Str::password(40)],
            );
            $provisioner->addMember($world->tenant, $user, $role);
            $world->users[$key] = $user;

            $joined = $world->day(-$daysAgo);
            $employee = Employee::create([
                'user_id' => $user->id, 'first_name' => $first, 'last_name' => $last, 'name' => $user->name, 'email' => $user->email,
                'phone' => '+91 00000 000'.str_pad((string) count($world->employees), 2, '0', STR_PAD_LEFT),
                'title' => $title, 'department_id' => $world->departments[$department]->id, 'location' => $location,
                'employment_type' => $type, 'status' => 'ACTIVE', 'manager_id' => $world->employees[$manager]->id,
                'manager_name' => $world->employees[$manager]->name, 'allocation_pct' => $allocation, 'billable' => $billable,
                'joined_at' => $joined, 'created_by' => $owner->id,
            ]);
            $world->employees[$key] = $employee;

            foreach ($skills as $skill => $level) {
                EmployeeSkill::create(['employee_id' => $employee->id, 'name' => $skill, 'level' => $level]);
            }
            EmployeeTimelineEvent::create(['employee_id' => $employee->id, 'action' => 'joined', 'title' => "Joined as {$title}", 'date' => $joined, 'actor_id' => $owner->id]);
        }

        $feedback = [
            ['rohan', 'neha', 'MANAGER', 'Handled the storefront release calmly and kept everyone informed. Next step: lead a project end to end.'],
            ['rohan', 'sara', 'PEER', 'Great to work with. Always asks about the edge cases before building.'],
            ['arjun', 'priya', 'PRAISE', 'Excellent preparation for the Bluepeak demo.'],
            ['sara', 'neha', 'CONSTRUCTIVE', 'Share early drafts sooner so engineering can flag constraints.'],
        ];
        foreach ($feedback as [$about, $from, $type, $body]) {
            EmployeeFeedback::create(['employee_id' => $world->employees[$about]->id, 'type' => $type, 'body' => $body, 'author_id' => $world->id($from), 'author_name' => $world->name($from)]);
        }
    }
}
