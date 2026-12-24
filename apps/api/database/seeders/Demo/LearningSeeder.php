<?php

namespace Database\Seeders\Demo;

use App\Models\JobRole;
use App\Models\LearningItem;
use App\Models\SkillEndorsement;
use Illuminate\Database\Seeder;

/** Job roles with required skills, learning plans and skill endorsements. */
class LearningSeeder extends Seeder
{
    public function run(DemoWorld $world): void
    {
        $roles = [
            ['Full-stack Developer', 'Mid', 'Builds features from database to screen.', ['Laravel' => 4, 'React' => 4, 'MySQL' => 4, 'Testing' => 3], ['rohan']],
            ['Account Executive', 'Mid', 'Owns deals from first call to signature.', ['Negotiation' => 4, 'CRM' => 4, 'Presentations' => 3], ['arjun']],
            ['Product Designer', 'Senior', 'Designs flows and screens with users.', ['Figma' => 5, 'Prototyping' => 4, 'Accessibility' => 4], ['sara']],
        ];
        foreach ($roles as [$name, $level, $description, $skills, $people]) {
            $role = JobRole::create([
                'name' => $name, 'level' => $level, 'description' => $description,
                'required_skills' => array_map(fn ($skill, $needed) => ['name' => $skill, 'level' => $needed], array_keys($skills), $skills),
            ]);
            foreach ($people as $who) {
                $world->employees[$who]->forceFill(['job_role_id' => $role->id])->save();
            }
        }

        // who, title, type, skill, status, progress, hours, due offset, assigned by
        $items = [
            ['rohan', 'Automated testing basics', 'COURSE', 'Testing', 'IN_PROGRESS', 40, 8, 21, 'neha'],
            ['rohan', 'Database indexing in practice', 'COURSE', 'MySQL', 'NOT_STARTED', 0, 5, 45, 'neha'],
            ['sara', 'Accessible design checklist', 'BOOK', 'Accessibility', 'COMPLETED', 100, 6, -10, null],
            ['arjun', 'Negotiation practice with Priya', 'MENTORING', 'Negotiation', 'IN_PROGRESS', 50, 4, 14, 'priya'],
            ['vikram', 'Service desk certification', 'CERTIFICATION', 'Troubleshooting', 'NOT_STARTED', 0, 20, 60, null],
            ['owner', 'Reading a balance sheet', 'COURSE', null, 'IN_PROGRESS', 25, 3, 30, null],
        ];
        foreach ($items as [$who, $title, $type, $skill, $status, $progress, $hours, $due, $by]) {
            LearningItem::create([
                'user_id' => $world->id($who), 'title' => $title, 'type' => $type, 'skill' => $skill, 'status' => $status, 'progress' => $progress, 'duration_hours' => $hours,
                'due_date' => $world->day($due), 'completed_at' => $status === 'COMPLETED' ? $world->at(-11) : null,
                'assigned_by' => $by ? $world->id($by) : null, 'assigned_by_name' => $by ? $world->name($by) : null, 'created_at' => $world->at(-30),
            ]);
        }

        // Endorsed skills are stored in lower case.
        foreach ([['rohan', 'laravel', 'neha'], ['rohan', 'react', 'sara'], ['sara', 'figma', 'neha'], ['sara', 'figma', 'rohan'], ['arjun', 'crm', 'priya']] as [$who, $skill, $by]) {
            SkillEndorsement::create(['employee_id' => $world->employees[$who]->id, 'skill' => $skill, 'endorser_id' => $world->id($by), 'endorser_name' => $world->name($by)]);
        }
    }
}
