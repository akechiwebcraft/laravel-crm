<?php

namespace App\Authorization;

/**
 * Modules a workspace can switch off, and the permission prefixes each owns.
 * Switching a module off removes those permissions from everyone in the
 * workspace, owners included, so its API routes deny and its UI hides —
 * through the one permission check everything already goes through.
 * Core modules (people directory, notifications, notes, settings) cannot be
 * switched off because other modules lean on them.
 */
final class ModuleRegistry
{
    /** key => [label, description, permission prefixes] */
    public const MODULES = [
        'crm' => ['CRM', 'Leads, contacts and companies', ['crm.']],
        'sales' => ['Sales', 'Deals and the pipeline', ['sales.']],
        'billing' => ['Billing', 'Invoices, payments and credit notes', ['billing.']],
        'projects' => ['Projects', 'Projects and WBS plans', ['project.', 'wbs.']],
        'tasks' => ['Tasks', 'Task board and lists', ['task.']],
        'timesheets' => ['Timesheets', 'Time tracking and approvals', ['timesheet.']],
        'helpdesk' => ['Helpdesk', 'Support tickets', ['help.']],
        'kb' => ['Knowledge base', 'Help articles', ['kb.']],
        'leave' => ['Leave', 'Leave requests and balances', ['leave.']],
        'attendance' => ['Attendance', 'Check-in and corrections', ['attendance.']],
        'performance' => ['Performance', 'Goals and reviews', ['performance.']],
        'recruitment' => ['Recruitment', 'Hiring pipeline', ['recruitment.']],
        'learning' => ['Skills & learning', 'Learning plans and job roles', ['learning.']],
        'payroll' => ['Payroll', 'Pay runs and payslips', ['payroll.']],
        'assistant' => ['AI assistant', 'Chat grounded on workspace records', ['assistant.']],
        'workflow' => ['Workflows', 'Approval workflows', ['workflow.']],
        'reports' => ['Reports', 'Report builder and dashboards', ['report.']],
        'workplace' => ['Workplace', 'Assets, announcements, policies and expenses', ['workplace.']],
    ];

    /** @param list<string> $disabledModules @return list<string> */
    public static function prefixes(array $disabledModules): array
    {
        $out = [];
        foreach ($disabledModules as $m) {
            array_push($out, ...(self::MODULES[$m][2] ?? []));
        }

        return $out;
    }

    /** @param list<string> $prefixes */
    public static function blocked(array $prefixes, string $permission): bool
    {
        foreach ($prefixes as $p) {
            if (str_starts_with($permission, $p) || $permission === rtrim($p, '.').'.*') {
                return true;
            }
        }

        return false;
    }
}
