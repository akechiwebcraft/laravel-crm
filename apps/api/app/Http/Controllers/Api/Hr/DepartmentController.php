<?php

namespace App\Http\Controllers\Api\Hr;

use App\Http\Controllers\Api\ApiController;
use App\Models\Department;
use App\Models\Employee;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/** Department catalog. The Node version kept this as a read-only filter facet. */
class DepartmentController extends ApiController
{
    public function index(): JsonResponse
    {
        $departments = Department::query()
            ->withCount('employees') // live employees only: the relation honours soft deletes
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get()
            ->map(self::present(...));

        return ApiResponse::ok($departments);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules());
        $this->assertNameFree($data['name']);

        $department = Department::create([
            'name' => trim($data['name']),
            'sort_order' => $data['sortOrder'] ?? (int) Department::max('sort_order') + 1,
        ]);
        $this->audit->record('employee', 'employee.department', $department->id, 'CREATE', ['name' => $department->name]);

        return ApiResponse::created(self::present($department->loadCount('employees')), 'Department created');
    }

    /** A rename reaches every employee at once: they reference the row, not the name. */
    public function update(Request $request, string $id): JsonResponse
    {
        $department = Department::findOrFail($id);
        $data = $request->validate($this->rules(partial: true));
        if (isset($data['name'])) {
            $this->assertNameFree($data['name'], $department->id);
            $department->name = trim($data['name']);
        }
        if (array_key_exists('sortOrder', $data) && $data['sortOrder'] !== null) {
            $department->sort_order = $data['sortOrder'];
        }
        $department->save();
        $this->audit->record('employee', 'employee.department', $department->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($department->loadCount('employees')), 'Department updated');
    }

    public function destroy(string $id): JsonResponse
    {
        $department = Department::findOrFail($id);
        $inUse = $department->employees()->count();
        if ($inUse > 0) {
            throw new ConflictHttpException("{$inUse} employee(s) are still in {$department->name}. Move them first.");
        }

        DB::transaction(function () use ($department) {
            // Removed employees still point here; detach them so the delete can go through.
            Employee::onlyTrashed()->where('department_id', $department->id)->update(['department_id' => null]);
            $department->delete();
        });
        $this->audit->record('employee', 'employee.department', $department->id, 'DELETE', ['name' => $department->name]);

        return ApiResponse::ok(null, 'Department deleted');
    }

    private function assertNameFree(string $name, ?string $ignoreId = null): void
    {
        $taken = Department::query()
            ->whereRaw('LOWER(name) = ?', [mb_strtolower(trim($name))])
            ->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))
            ->exists();
        if ($taken) {
            throw ValidationException::withMessages(['name' => 'A department with this name already exists.']);
        }
    }

    /** @return array<string, mixed> */
    private function rules(bool $partial = false): array
    {
        return [
            'name' => [$partial ? 'sometimes' : 'required', 'string', 'min:2', 'max:120'],
            'sortOrder' => ['nullable', 'integer', 'min:0', 'max:10000'],
        ];
    }

    /** @return array<string, mixed> */
    private static function present(Department $d): array
    {
        return [
            'id' => $d->id,
            'name' => $d->name,
            'sortOrder' => $d->sort_order,
            'employeeCount' => (int) ($d->employees_count ?? 0),
            'updatedAt' => $d->updated_at?->toIso8601String(),
        ];
    }
}
