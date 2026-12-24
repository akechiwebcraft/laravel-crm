<?php

namespace Database\Seeders\Demo;

use App\Models\Note;
use App\Models\Notification;
use Illuminate\Database\Seeder;

/**
 * Sticky notes for the owner. Notifications need no rows of their own: the
 * app raised them while the other modules were filled; half of
 * them are marked as read here.
 */
class NotesSeeder extends Seeder
{
    public function run(DemoWorld $world): void
    {
        $notes = [
            ['Call Cobalt Finance about the security review', 'amber', 'Work', 'IN_PROGRESS'],
            ['Ideas for the team day: museum, boat trip, cooking class', 'sky', 'Ideas', 'NOT_STARTED'],
            ['Send Northwind the renewal offer', 'emerald', 'Work', 'NOT_STARTED'],
            ['Book the meeting room for Monday', 'rose', 'General', 'DONE'],
        ];
        foreach ($notes as $i => [$text, $color, $category, $status]) {
            Note::create(['user_id' => $world->id('owner'), 'text' => $text, 'color' => $color, 'category' => $category, 'status' => $status, 'position' => $i]);
        }

        $ids = Notification::where('user_id', $world->id('owner'))->pluck('id');
        Notification::whereIn('id', $ids->take(intdiv($ids->count(), 2)))->update(['read_at' => now()]);
    }
}
