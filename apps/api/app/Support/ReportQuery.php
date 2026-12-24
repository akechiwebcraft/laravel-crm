<?php

namespace App\Support;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Allowlist-only report builder (reporting-service's report-query + dataset
 * registry), run against the live tables.
 *
 * Injection safety rests on the same two rules as the Node builder: every
 * SQL fragment emitted comes from the registry below, keyed by name — a name
 * the client sends is only ever used to look one up — and every client value
 * is a bound parameter. Tenant scope is always the first predicate and comes
 * from the request, never the body.
 *
 * Each dataset names the permission that already lets someone see every row
 * of that module in the app, so a report can never show more than the
 * module itself would (e.g. timesheets need timesheet.approve, not .read).
 */
final class ReportQuery
{
    public const MAX_ROWS = 1000;

    public const MAX_GROUP_BY = 2;

    public const AGGREGATES = ['count', 'sum', 'avg', 'min', 'max'];

    public const OPS_BY_TYPE = [
        'string' => ['eq', 'ne', 'contains', 'in', 'is_null', 'not_null'],
        'number' => ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'is_null', 'not_null'],
        'money' => ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'is_null', 'not_null'],
        'date' => ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'is_null', 'not_null'],
    ];

    /**
     * key => [label, table, permission, softDeletes, defaultSort, columns]
     * column: key => [sql expression, label, type, groupable, aggregatable]
     * Money columns are integer cents; summing them across currencies is
     * refused (see validate()).
     */
    public static function datasets(): array
    {
        $month = fn (string $col) => "substr({$col}, 1, 7)";

        return [
            'leads' => ['Leads', 'leads', 'crm.lead.read', true, 'created_at', [
                'name' => ['name', 'Name', 'string', false, false],
                'company' => ['company', 'Company', 'string', true, false],
                'source' => ['source', 'Source', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'ownerName' => ['owner_name', 'Owner', 'string', true, false],
                'score' => ['score', 'Score', 'number', false, true],
                'valueCents' => ['value_cents', 'Value', 'money', false, true],
                'currency' => ['currency', 'Currency', 'string', true, false],
                'createdAt' => ['created_at', 'Created', 'date', false, false],
                'createdMonth' => [$month('created_at'), 'Created (month)', 'string', true, false],
            ]],
            'deals' => ['Deals', 'deals', 'sales.read', true, 'created_at', [
                'name' => ['name', 'Name', 'string', false, false],
                'account' => ['account', 'Account', 'string', true, false],
                'ownerName' => ['owner_name', 'Owner', 'string', true, false],
                'stage' => ['stage', 'Stage', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'source' => ['source', 'Source', 'string', true, false],
                'amountCents' => ['amount_cents', 'Amount', 'money', false, true],
                'currency' => ['currency', 'Currency', 'string', true, false],
                'probability' => ['probability', 'Probability %', 'number', false, true],
                'expectedClose' => ['expected_close_date', 'Expected close', 'date', false, false],
                'expectedCloseMonth' => [$month('expected_close_date'), 'Expected close (month)', 'string', true, false],
                'createdAt' => ['created_at', 'Created', 'date', false, false],
                'createdMonth' => [$month('created_at'), 'Created (month)', 'string', true, false],
            ]],
            'tasks' => ['Tasks', 'tasks', 'task.read', true, 'created_at', [
                'title' => ['title', 'Title', 'string', false, false],
                'type' => ['LOWER(type)', 'Type', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'priority' => ['LOWER(priority)', 'Priority', 'string', true, false],
                'assigneeName' => ['assignee_name', 'Assignee', 'string', true, false],
                'storyPoints' => ['story_points', 'Story points', 'number', false, true],
                'dueDate' => ['due_date', 'Due', 'date', false, false],
                'createdAt' => ['created_at', 'Created', 'date', false, false],
                'completedAt' => ['completed_at', 'Completed', 'date', false, false],
                'completedMonth' => [$month('completed_at'), 'Completed (month)', 'string', true, false],
            ]],
            'projects' => ['Projects', 'projects', 'project.read', true, 'created_at', [
                'name' => ['name', 'Name', 'string', false, false],
                'clientName' => ['client_name', 'Client', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'priority' => ['LOWER(priority)', 'Priority', 'string', true, false],
                'progress' => ['progress', 'Progress %', 'number', false, true],
                'budgetCents' => ['budget_cents', 'Budget', 'money', false, true],
                'currency' => ['currency', 'Currency', 'string', true, false],
                'dueDate' => ['due_date', 'Due', 'date', false, false],
                'createdAt' => ['created_at', 'Created', 'date', false, false],
            ]],
            'timesheets' => ['Timesheets', 'timesheets', 'timesheet.approve', false, 'period_start', [
                'ownerName' => ['owner_name', 'Person', 'string', true, false],
                'periodStart' => ['period_start', 'Week of', 'date', false, false],
                'periodMonth' => [$month('period_start'), 'Month', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'totalHours' => ['(total_minutes / 60.0)', 'Hours', 'number', false, true],
                'billableHours' => ['(billable_minutes / 60.0)', 'Billable hours', 'number', false, true],
            ]],
            'tickets' => ['Tickets', 'tickets', 'help.update', false, 'created_at', [
                'subject' => ['subject', 'Subject', 'string', false, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'priority' => ['LOWER(priority)', 'Priority', 'string', true, false],
                'assigneeName' => ['assignee_name', 'Assignee', 'string', true, false],
                'reporterName' => ['reporter_name', 'Reporter', 'string', true, false],
                'createdAt' => ['created_at', 'Created', 'date', false, false],
                'createdMonth' => [$month('created_at'), 'Created (month)', 'string', true, false],
                'resolvedAt' => ['resolved_at', 'Resolved', 'date', false, false],
            ]],
            'invoices' => ['Invoices', 'invoices', 'billing.invoice.read', false, 'issue_date', [
                'number' => ['number', 'Number', 'string', false, false],
                'billTo' => ['bill_to_name', 'Bill to', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'currency' => ['currency', 'Currency', 'string', true, false],
                'totalCents' => ['total_cents', 'Total', 'money', false, true],
                'paidCents' => ['paid_cents', 'Paid', 'money', false, true],
                'issueDate' => ['issue_date', 'Issued', 'date', false, false],
                'issueMonth' => [$month('issue_date'), 'Issued (month)', 'string', true, false],
                'dueDate' => ['due_date', 'Due', 'date', false, false],
            ]],
            'employees' => ['Employees', 'employees', 'employee.read', true, 'created_at', [
                'name' => ['name', 'Name', 'string', false, false],
                'title' => ['title', 'Title', 'string', true, false],
                'location' => ['location', 'Location', 'string', true, false],
                'employmentType' => ['LOWER(employment_type)', 'Employment type', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'managerName' => ['manager_name', 'Manager', 'string', true, false],
                'allocationPct' => ['allocation_pct', 'Allocation %', 'number', false, true],
                'joinedAt' => ['joined_at', 'Joined', 'date', false, false],
                'joinedMonth' => [$month('joined_at'), 'Joined (month)', 'string', true, false],
            ]],
            'leave' => ['Leave requests', 'leave_requests', 'leave.request.approve', false, 'start_date', [
                'ownerName' => ['owner_name', 'Person', 'string', true, false],
                'status' => ['LOWER(status)', 'Status', 'string', true, false],
                'days' => ['(days_halves / 2.0)', 'Days', 'number', false, true],
                'startDate' => ['start_date', 'Starts', 'date', false, false],
                'startMonth' => [$month('start_date'), 'Month', 'string', true, false],
            ]],
        ];
    }

    /** @return array<string, mixed>|null */
    public static function dataset(string $key): ?array
    {
        $d = self::datasets()[$key] ?? null;

        return $d ? ['key' => $key, 'label' => $d[0], 'table' => $d[1], 'permission' => $d[2], 'softDeletes' => $d[3], 'defaultSort' => $d[4], 'columns' => $d[5]] : null;
    }

    /**
     * Validate a definition; throws a ValidationException listing every problem.
     *
     * @return array<string, mixed> the definition, normalised
     */
    public static function validate(array $dataset, mixed $def): array
    {
        $errors = [];
        if (! is_array($def)) {
            throw ValidationException::withMessages(['definition' => 'The report definition must be an object.']);
        }
        $cols = $dataset['columns'];
        $columns = array_values(array_filter((array) ($def['columns'] ?? []), 'is_string'));
        $groupBy = array_values(array_filter((array) ($def['groupBy'] ?? []), 'is_string'));
        $aggregates = array_values(array_filter((array) ($def['aggregates'] ?? []), 'is_array'));
        $filters = array_values(array_filter((array) ($def['filters'] ?? []), 'is_array'));

        if (! $columns && ! $groupBy && ! $aggregates) {
            $errors[] = 'Pick at least one column, grouping or total.';
        }
        if (count($groupBy) > self::MAX_GROUP_BY) {
            $errors[] = 'Group by at most '.self::MAX_GROUP_BY.' columns.';
        }
        foreach ($columns as $c) {
            if (! isset($cols[$c])) {
                $errors[] = "Unknown column \"{$c}\".";
            }
        }
        foreach ($groupBy as $g) {
            if (! isset($cols[$g])) {
                $errors[] = "Unknown group-by column \"{$g}\".";
            } elseif (! $cols[$g][3]) {
                $errors[] = "\"{$cols[$g][1]}\" cannot be grouped by.";
            }
        }
        $moneyAgg = false;
        foreach ($aggregates as $a) {
            $fn = $a['fn'] ?? null;
            $col = $a['column'] ?? null;
            if (! in_array($fn, self::AGGREGATES, true)) {
                $errors[] = 'Totals are count, sum, avg, min or max.';
            } elseif ($fn !== 'count') {
                if (! is_string($col) || ! isset($cols[$col]) || ! $cols[$col][4]) {
                    $errors[] = ucfirst($fn).' needs a numeric column.';
                } elseif ($cols[$col][2] === 'money') {
                    $moneyAgg = true;
                }
            } elseif ($col !== null && (! is_string($col) || ! isset($cols[$col]))) {
                $errors[] = "Unknown count column \"{$col}\".";
            }
        }
        $currencyPinned = false;
        foreach ($filters as $f) {
            $field = $f['field'] ?? null;
            $op = $f['op'] ?? null;
            if (! is_string($field) || ! isset($cols[$field])) {
                $errors[] = 'Unknown filter column "'.(is_string($field) ? $field : '?').'".';

                continue;
            }
            $type = $cols[$field][2];
            if (! in_array($op, self::OPS_BY_TYPE[$type], true)) {
                $errors[] = "\"{$op}\" cannot filter \"{$cols[$field][1]}\".";

                continue;
            }
            if ($op === 'in' && (! is_array($f['values'] ?? null) || ! $f['values'])) {
                $errors[] = "\"{$cols[$field][1]}\" in … needs at least one value.";
            }
            if ($op === 'between' && (! isset($f['from']) || ! isset($f['to']))) {
                $errors[] = "\"{$cols[$field][1]}\" between needs from and to.";
            }
            if (in_array($op, ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains'], true) && (! isset($f['value']) || ! is_scalar($f['value']) || $f['value'] === '')) {
                $errors[] = "Give a value for \"{$cols[$field][1]}\".";
            }
            foreach (array_merge([$f['value'] ?? null, $f['from'] ?? null, $f['to'] ?? null], (array) ($f['values'] ?? [])) as $v) {
                if ($v !== null && $v !== '' && in_array($type, ['number', 'money'], true) && ! is_numeric($v)) {
                    $errors[] = "\"{$cols[$field][1]}\" expects a number.";
                    break;
                }
                if ($v !== null && $v !== '' && $type === 'date' && (! is_string($v) || ! strtotime($v))) {
                    $errors[] = "\"{$cols[$field][1]}\" expects a date.";
                    break;
                }
            }
            if ($field === 'currency' && $op === 'eq') {
                $currencyPinned = true;
            }
        }
        if ($moneyAgg && ! $currencyPinned && ! in_array('currency', $groupBy, true)) {
            $errors[] = 'Totals of money only make sense in one currency: group by currency or filter currency = one value.';
        }
        $outputs = self::outputs(['columns' => $columns, 'groupBy' => $groupBy, 'aggregates' => $aggregates]);
        $sort = $def['sort'] ?? null;
        if ($sort !== null && (! is_array($sort) || ! in_array($sort['field'] ?? null, $outputs, true))) {
            $errors[] = 'Sort by one of the report\'s own columns.';
        }
        $chart = $def['chart'] ?? 'table';
        if (! in_array($chart, ['table', 'bar', 'stat'], true)) {
            $errors[] = 'Chart is table, bar or stat.';
        }
        if ($chart === 'bar' && (count($groupBy) !== 1 || ! $aggregates)) {
            $errors[] = 'A bar chart needs exactly one grouping and at least one total.';
        }
        if ($chart === 'stat' && ($groupBy || count($aggregates) !== 1)) {
            $errors[] = 'A single-number report needs one total and no grouping.';
        }
        if ($errors) {
            throw ValidationException::withMessages(['definition' => array_values(array_unique($errors))]);
        }

        return [
            'columns' => $columns, 'groupBy' => $groupBy, 'filters' => $filters,
            'aggregates' => array_map(fn ($a) => ['fn' => $a['fn'], 'column' => $a['column'] ?? null], $aggregates),
            'sort' => $sort ? ['field' => $sort['field'], 'dir' => ($sort['dir'] ?? 'asc') === 'desc' ? 'desc' : 'asc'] : null,
            'limit' => min(max((int) ($def['limit'] ?? self::MAX_ROWS), 1), self::MAX_ROWS),
            'chart' => $chart,
        ];
    }

    /** @return list<string> */
    public static function outputs(array $def): array
    {
        $aliases = array_map(fn ($a) => self::alias($a), $def['aggregates']);
        if ($def['groupBy']) {
            return [...$def['groupBy'], ...$aliases];
        }

        return $aliases ?: $def['columns'];
    }

    public static function alias(array $agg): string
    {
        return $agg['fn'].'_'.($agg['column'] ?? 'all');
    }

    /** @return array{columns: list<array{key: string, label: string, type: string}>, rows: list<array<string, mixed>>, rowCount: int, truncated: bool} */
    public static function run(array $dataset, array $def, string $tenantId): array
    {
        $cols = $dataset['columns'];
        $q = DB::table($dataset['table'])->where('tenant_id', $tenantId);
        if ($dataset['softDeletes']) {
            $q->whereNull('deleted_at');
        }
        $wrap = fn (string $alias) => $q->getGrammar()->wrap($alias);

        if ($def['groupBy'] || $def['aggregates']) {
            foreach ($def['groupBy'] as $g) {
                $q->selectRaw("{$cols[$g][0]} as {$wrap($g)}");
                $q->groupByRaw($cols[$g][0]);
            }
            foreach ($def['aggregates'] as $a) {
                $expr = $a['fn'] === 'count'
                    ? ($a['column'] ? "COUNT({$cols[$a['column']][0]})" : 'COUNT(*)')
                    : strtoupper($a['fn'])."({$cols[$a['column']][0]})";
                $q->selectRaw("{$expr} as {$wrap(self::alias($a))}");
            }
        } else {
            foreach ($def['columns'] as $c) {
                $q->selectRaw("{$cols[$c][0]} as {$wrap($c)}");
            }
        }
        foreach ($def['filters'] as $f) {
            self::filter($q, $cols[$f['field']], $f);
        }
        if ($def['sort']) {
            $q->orderByRaw("{$wrap($def['sort']['field'])} {$def['sort']['dir']}");
        } elseif (! $def['groupBy'] && ! $def['aggregates']) {
            $q->orderByDesc($dataset['defaultSort']);
        } elseif ($def['groupBy']) {
            $q->orderByRaw($cols[$def['groupBy'][0]][0]);
        }
        $rows = $q->limit($def['limit'] + 1)->get()->map(fn ($r) => (array) $r)->all();
        $truncated = count($rows) > $def['limit'];
        $rows = array_slice($rows, 0, $def['limit']);

        // Normalise numbers (drivers return numeric strings) and round averages/hours.
        $types = [];
        foreach (self::outputs($def) as $key) {
            if (isset($cols[$key])) {
                $types[$key] = ['label' => $cols[$key][1], 'type' => $cols[$key][2]];
            } else {
                [$fn, $col] = explode('_', $key, 2);
                $base = $cols[$col] ?? null;
                $types[$key] = [
                    'label' => $fn === 'count' ? ($base ? "Count of {$base[1]}" : 'Count') : ucfirst($fn).' of '.$base[1],
                    'type' => $fn === 'count' ? 'number' : $base[2],
                ];
            }
        }
        foreach ($rows as &$row) {
            foreach ($row as $k => $v) {
                if ($v !== null && in_array($types[$k]['type'] ?? null, ['number', 'money'], true)) {
                    $n = (float) $v;
                    $row[$k] = $types[$k]['type'] === 'money' ? (int) round($n) : (floor($n) == $n ? (int) $n : round($n, 2));
                }
            }
        }

        return [
            'columns' => array_map(fn ($k) => ['key' => $k] + $types[$k], array_keys($types)),
            'rows' => $rows, 'rowCount' => count($rows), 'truncated' => $truncated,
        ];
    }

    private static function filter(Builder $q, array $col, array $f): void
    {
        [$expr, , $type] = $col;
        $val = fn ($v) => in_array($type, ['number', 'money'], true) ? $v + 0 : ($type === 'date' ? date('Y-m-d', strtotime((string) $v)) : (string) $v);
        $op = ['eq' => '=', 'ne' => '<>', 'gt' => '>', 'gte' => '>=', 'lt' => '<', 'lte' => '<='];
        // Dates compare on the day: a timestamp column is cut to its date first.
        $lhs = $type === 'date' ? "substr({$expr}, 1, 10)" : ($type === 'string' && $f['op'] !== 'is_null' && $f['op'] !== 'not_null' ? "LOWER({$expr})" : $expr);
        $str = fn ($v) => $type === 'string' ? mb_strtolower((string) $v) : $val($v);
        match ($f['op']) {
            'eq', 'ne', 'gt', 'gte', 'lt', 'lte' => $q->whereRaw("{$lhs} {$op[$f['op']]} ?", [$str($f['value'])]),
            // '!' is the escape character: unlike a backslash it means the same in SQLite and MySQL.
            'contains' => $q->whereRaw("{$lhs} LIKE ? ESCAPE '!'", ['%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower((string) $f['value'])).'%']),
            'in' => $q->whereRaw("{$lhs} IN (".implode(',', array_fill(0, count($f['values']), '?')).')', array_map($str, $f['values'])),
            'between' => $q->whereRaw("{$lhs} BETWEEN ? AND ?", [$str($f['from']), $str($f['to'])]),
            'is_null' => $q->whereRaw("{$expr} IS NULL"),
            'not_null' => $q->whereRaw("{$expr} IS NOT NULL"),
        };
    }
}
