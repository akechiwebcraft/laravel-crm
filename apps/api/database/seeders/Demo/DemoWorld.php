<?php

namespace Database\Seeders\Demo;

use App\Models\Company;
use App\Models\Contact;
use App\Models\Deal;
use App\Models\Department;
use App\Models\Employee;
use App\Models\Project;
use App\Models\Task;
use App\Models\Tenant;
use App\Models\User;
use Carbon\CarbonImmutable;

/**
 * What the module seeders share: the workspace, and the records made so far
 * under short keys ("priya", "northwind"), so later modules can refer to them.
 */
final class DemoWorld
{
    /** @var array<string, User> "owner" plus the sample colleagues */
    public array $users = [];

    /** @var array<string, Employee> same keys as */
    public array $employees = [];

    /** @var array<string, Department> */
    public array $departments = [];

    /** @var array<string, Company> */
    public array $companies = [];

    /** @var array<string, Contact> keyed by the company's key: its main contact */
    public array $contacts = [];

    /** @var array<string, Deal> */
    public array $deals = [];

    /** @var array<string, Project> */
    public array $projects = [];

    /** @var array<string, Task> */
    public array $tasks = [];

    public readonly CarbonImmutable $today;

    public function __construct(public readonly Tenant $tenant, User $owner)
    {
        $this->users['owner'] = $owner;
        $this->today = CarbonImmutable::today();
    }

    /** A date relative to today, so the sample data is never out of date. */
    public function day(int $offset): CarbonImmutable
    {
        return $this->today->addDays($offset);
    }

    /** A moment on a relative day; for past days only, or it lies in the future. */
    public function at(int $offset, int $hour = 10, int $minute = 0): CarbonImmutable
    {
        return $this->day($offset)->setTime($hour, $minute);
    }

    /** The same day, or the next Monday when it falls on a weekend. */
    public function workday(CarbonImmutable $day): CarbonImmutable
    {
        return $day->isWeekend() ? $day->next(CarbonImmutable::MONDAY) : $day;
    }

    public function id(string $user): string
    {
        return $this->users[$user]->id;
    }

    public function name(string $user): string
    {
        return $this->users[$user]->name;
    }
}
