<?php

namespace Database\Seeders\Demo;

use App\Models\KbArticle;
use App\Models\KbArticleVote;
use App\Models\KbCategory;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/** Help articles, published and draft, with a few votes. */
class KnowledgeBaseSeeder extends Seeder
{
    /** category, title, summary, status, featured, views, tags, body */
    private const ARTICLES = [
        ['Getting started', 'Your first day in the CRM', 'Where to find things and what to do first.', 'PUBLISHED', true, 42, ['basics'], "## Start here\n\nOpen **Dashboard** for an overview of your day.\n\n1. Check the tasks assigned to you.\n2. Open **CRM** to see companies, contacts and leads.\n3. Record your hours under **Timesheets**.\n\nQuestions? Create a ticket under **Help**."],
        ['Getting started', 'How to record your hours', 'Fill in and submit your weekly timesheet.', 'PUBLISHED', false, 31, ['timesheets'], "## Every week\n\n1. Open **Timesheets**.\n2. Add the project, the task and the time for each day.\n3. Submit the week.\n\nIf it is sent back, read the note, correct it and submit again."],
        ['Sales', 'Moving a lead to a deal', 'When a lead is ready and what to fill in.', 'PUBLISHED', true, 27, ['leads', 'deals'], "## When is a lead ready?\n\n- You know who decides.\n- There is a budget.\n- There is a date.\n\nMark the lead as qualified, then create a deal with the amount and the expected close date."],
        ['People', 'Asking for leave', 'Request leave and see your balance.', 'PUBLISHED', false, 19, ['leave'], "## Request leave\n\nOpen **Leave**, choose the type and the dates, and send the request. You are told as soon as it is decided.\n\nA request cannot run into a new year: make one request for each year."],
        ['Sales', 'Discount guidelines', 'Draft: how much discount may be given.', 'DRAFT', false, 0, ['pricing'], "## To be agreed\n\nThis article is still being written."],
    ];

    public function run(DemoWorld $world): void
    {
        $categories = [];
        foreach (['Getting started' => 'The basics for everyone', 'Sales' => 'Leads, deals and pricing', 'People' => 'Leave, payroll and policies'] as $name => $description) {
            $categories[$name] = KbCategory::create(['name' => $name, 'slug' => Str::slug($name), 'description' => $description, 'sort_order' => (count($categories) + 1) * 10])->id;
        }

        foreach (self::ARTICLES as $i => [$category, $title, $summary, $status, $featured, $views, $tags, $body]) {
            $published = $status === 'PUBLISHED';
            $voters = $published ? array_slice(['priya', 'arjun', 'rohan', 'sara'], 0, 4 - $i) : [];
            $article = KbArticle::create([
                'title' => $title, 'slug' => Str::slug($title), 'summary' => $summary, 'body' => $body, 'status' => $status, 'category_id' => $categories[$category],
                'tags' => $tags, 'is_featured' => $featured, 'views' => $views, 'helpful_count' => count($voters),
                'published_at' => $published ? $world->at(-50 + $i * 5) : null, 'author_id' => $world->id('vikram'), 'author_name' => $world->name('vikram'),
                'created_at' => $world->at(-55 + $i * 5),
            ]);
            foreach ($voters as $who) {
                KbArticleVote::create(['article_id' => $article->id, 'user_id' => $world->id($who), 'helpful' => true]);
            }
        }
    }
}
