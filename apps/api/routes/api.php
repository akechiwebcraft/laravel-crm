<?php

use App\Http\Controllers\Api\Admin\AccessController;
use App\Http\Controllers\Api\Admin\InvitationController;
use App\Http\Controllers\Api\Assistant\AssistantController;
use App\Http\Controllers\Api\Attendance\AttendanceController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\Billing\InvoiceController;
use App\Http\Controllers\Api\Crm\ActivityController;
use App\Http\Controllers\Api\Crm\CompanyController;
use App\Http\Controllers\Api\Crm\ContactController;
use App\Http\Controllers\Api\Crm\ExportController;
use App\Http\Controllers\Api\Crm\ImportController;
use App\Http\Controllers\Api\Crm\LeadController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\Help\KnowledgeBaseController;
use App\Http\Controllers\Api\Help\TicketController;
use App\Http\Controllers\Api\Hr\DepartmentController;
use App\Http\Controllers\Api\Hr\EmployeeController;
use App\Http\Controllers\Api\Hr\LearningController;
use App\Http\Controllers\Api\Hr\PerformanceController;
use App\Http\Controllers\Api\Hr\RecruitmentController;
use App\Http\Controllers\Api\Leave\LeaveController;
use App\Http\Controllers\Api\Me\NoteController;
use App\Http\Controllers\Api\Me\NotificationController;
use App\Http\Controllers\Api\Payroll\PayrollController;
use App\Http\Controllers\Api\Projects\ProjectController;
use App\Http\Controllers\Api\Projects\ProjectRequestController;
use App\Http\Controllers\Api\Projects\WbsController;
use App\Http\Controllers\Api\PublicSiteController;
use App\Http\Controllers\Api\Reporting\ReportController;
use App\Http\Controllers\Api\Reporting\SearchController;
use App\Http\Controllers\Api\Sales\DealController;
use App\Http\Controllers\Api\Settings\SettingsController;
use App\Http\Controllers\Api\Tasks\TaskController;
use App\Http\Controllers\Api\Timesheets\TimesheetController;
use App\Http\Controllers\Api\UserDirectoryController;
use App\Http\Controllers\Api\Workflow\ApprovalsInboxController;
use App\Http\Controllers\Api\Workflow\WorkflowController;
use App\Http\Controllers\Api\Workplace\WorkplaceController;
use Illuminate\Support\Facades\Route;

/*
| Every route here lives under /api/v1 and MUST declare its access rule:
| `permission:<key>`, `authenticated` or `public`. EnsureRouteIsAnnotated
| rejects any route that declares none (deny-by-default).
*/

Route::post('auth/login', [AuthController::class, 'login'])
    ->middleware(['public', 'throttle:login']);

// The invitee has no account or session yet; the token is the credential.
Route::post('invitations/preview', [InvitationController::class, 'preview'])->middleware(['public', 'throttle:invite-accept']);
Route::post('invitations/accept', [InvitationController::class, 'accept'])->middleware(['public', 'throttle:invite-accept']);

// The public marketing site: published plans and help articles, and its contact form.
Route::prefix('public')->middleware('public')->group(function () {
    Route::get('plans', [PublicSiteController::class, 'plans']);
    Route::get('kb/articles', [PublicSiteController::class, 'articles']);
    Route::get('kb/articles/{slug}', [PublicSiteController::class, 'article']);
    Route::post('leads', [PublicSiteController::class, 'lead'])->middleware('throttle:10,1');
});

Route::middleware(['auth:sanctum', 'tenant'])->group(function () {
    Route::middleware('authenticated')->group(function () {
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::post('auth/password', [AuthController::class, 'changePassword'])->middleware('throttle:login');
        // Same-tenant member directory for pickers (id, name, email only).
        Route::get('users', UserDirectoryController::class);

        // The caller's own notifications and notes: scoped to the user inside, no other access exists.
        Route::get('notifications', [NotificationController::class, 'index']);
        Route::get('notifications/unread-count', [NotificationController::class, 'unreadCount']);
        Route::post('notifications/read-all', [NotificationController::class, 'markAllRead']);
        Route::post('notifications/{id}/read', [NotificationController::class, 'markRead']);
        Route::get('notifications/preferences', [NotificationController::class, 'preferences']);
        Route::put('notifications/preferences', [NotificationController::class, 'setPreference']);
        Route::get('notes', [NoteController::class, 'index']);
        Route::post('notes', [NoteController::class, 'store']);
        Route::patch('notes/{id}', [NoteController::class, 'update']);
        Route::post('notes/{id}/move', [NoteController::class, 'move']);
        Route::delete('notes/{id}', [NoteController::class, 'destroy']);

        // Custom field definitions: every member's record forms need them.
        Route::get('settings/custom-fields', [SettingsController::class, 'fields']);
        // Workplace items aimed at every member; acknowledging is checked against the audience inside.
        Route::get('workplace/announcements', [WorkplaceController::class, 'announcements']);
        Route::post('workplace/announcements/{id}/ack', [WorkplaceController::class, 'ackAnnouncement']);
        Route::get('workplace/policies', [WorkplaceController::class, 'policies']);
        Route::get('workplace/policies/{id}', [WorkplaceController::class, 'showPolicy']);
        Route::post('workplace/policies/{id}/ack', [WorkplaceController::class, 'ackPolicy']);
        Route::get('workplace/my-assets', [WorkplaceController::class, 'myAssets']);

        // Users & Access. The controllers also refuse escalation (see AccessController).
        Route::prefix('admin')->group(function () {
            Route::get('members', [AccessController::class, 'members'])->middleware('permission:identity.user.read');
            Route::patch('members/{userId}', [AccessController::class, 'updateMember'])->middleware('permission:identity.user.update');
            Route::get('roles', [AccessController::class, 'roles'])->middleware('permission:identity.user.read');
            Route::get('permissions', [AccessController::class, 'permissions'])->middleware('permission:identity.role.manage');
            Route::post('roles', [AccessController::class, 'storeRole'])->middleware('permission:identity.role.manage');
            Route::patch('roles/{id}', [AccessController::class, 'updateRole'])->middleware('permission:identity.role.manage');
            Route::delete('roles/{id}', [AccessController::class, 'destroyRole'])->middleware('permission:identity.role.manage');
            Route::get('invitations', [InvitationController::class, 'index'])->middleware('permission:identity.user.read');
            Route::post('invitations', [InvitationController::class, 'store'])->middleware('permission:identity.user.invite');
            Route::post('invitations/{id}/resend', [InvitationController::class, 'resend'])->middleware('permission:identity.user.invite');
            Route::delete('invitations/{id}', [InvitationController::class, 'destroy'])->middleware('permission:identity.user.invite');
        });

        // Global search is trimmed per type and per row inside, by each module's own permission.
        // The assistant: grounded on what the caller can already see.
        Route::prefix('assistant')->middleware('permission:assistant.use')->group(function () {
            Route::get('status', [AssistantController::class, 'status']);
            Route::get('conversations', [AssistantController::class, 'index']);
            Route::get('conversations/{id}', [AssistantController::class, 'show']);
            Route::delete('conversations/{id}', [AssistantController::class, 'destroy']);
            Route::post('chat', [AssistantController::class, 'chat'])->middleware('throttle:20,1');
        });
        Route::get('search', [SearchController::class, 'search']);
        Route::get('search/recent', [SearchController::class, 'recent']);
        Route::delete('search/recent', [SearchController::class, 'clearRecent']);

        // Everything waiting on the caller; each section is included only with that module's approve permission.
        Route::get('approvals/inbox', ApprovalsInboxController::class);
        // The home dashboard's widgets; sections the caller can't read come back null.
        Route::get('home/dashboard', DashboardController::class);
        // Approvers are named per request, so these are checked inside rather than by permission.
        Route::post('workflows/approvals/{id}/decide', [WorkflowController::class, 'decide']);
        Route::get('workflows/requests/{id}', [WorkflowController::class, 'showRequest']);
        Route::post('workflows/requests/{id}/cancel', [WorkflowController::class, 'cancel']);
    });

    // Knowledge base: readers see published articles; editors see and manage everything.
    Route::prefix('kb')->group(function () {
        Route::get('categories', [KnowledgeBaseController::class, 'categories'])->middleware('permission:kb.article.read');
        Route::post('categories', [KnowledgeBaseController::class, 'storeCategory'])->middleware('permission:kb.article.update');
        Route::patch('categories/{id}', [KnowledgeBaseController::class, 'updateCategory'])->middleware('permission:kb.article.update');
        Route::delete('categories/{id}', [KnowledgeBaseController::class, 'destroyCategory'])->middleware('permission:kb.article.update');
        Route::get('articles', [KnowledgeBaseController::class, 'index'])->middleware('permission:kb.article.read');
        Route::post('articles', [KnowledgeBaseController::class, 'store'])->middleware('permission:kb.article.update');
        Route::get('articles/{idOrSlug}', [KnowledgeBaseController::class, 'show'])->middleware('permission:kb.article.read');
        Route::patch('articles/{id}', [KnowledgeBaseController::class, 'update'])->middleware('permission:kb.article.update');
        Route::delete('articles/{id}', [KnowledgeBaseController::class, 'destroy'])->middleware('permission:kb.article.update');
        Route::post('articles/{id}/vote', [KnowledgeBaseController::class, 'vote'])->middleware('permission:kb.article.read');
    });

    Route::prefix('sales')->group(function () {
        Route::get('stages', [DealController::class, 'stages'])->middleware('permission:sales.read');
        Route::get('pipeline', [DealController::class, 'pipeline'])->middleware('permission:sales.read');
        Route::get('deals', [DealController::class, 'index'])->middleware('permission:sales.read');
        Route::post('deals', [DealController::class, 'store'])->middleware('permission:sales.create');
        Route::get('deals/{id}', [DealController::class, 'show'])->middleware('permission:sales.read');
        Route::match(['put', 'patch'], 'deals/{id}', [DealController::class, 'update'])->middleware('permission:sales.update');
        Route::post('deals/{id}/move', [DealController::class, 'move'])->middleware('permission:sales.update');
        Route::post('deals/{id}/notes', [DealController::class, 'addNote'])->middleware('permission:sales.update');
        Route::delete('deals/{id}', [DealController::class, 'destroy'])->middleware('permission:sales.delete');
    });

    Route::get('projects', [ProjectController::class, 'index'])->middleware('permission:project.read');
    Route::post('projects', [ProjectController::class, 'store'])->middleware('permission:project.create');
    Route::get('projects/requests', [ProjectRequestController::class, 'index'])->middleware('permission:project.request');
    Route::get('projects/requests/pending', [ProjectRequestController::class, 'pending'])->middleware('permission:project.request');
    Route::get('projects/{id}', [ProjectController::class, 'show'])->middleware('permission:project.read');
    Route::match(['put', 'patch'], 'projects/{id}', [ProjectController::class, 'update'])->middleware('permission:project.update');
    Route::delete('projects/{id}', [ProjectController::class, 'destroy'])->middleware('permission:project.delete');
    Route::post('projects/{id}/members', [ProjectController::class, 'addMember'])->middleware('permission:project.assign');
    Route::patch('projects/{id}/members/{memberId}', [ProjectController::class, 'updateMember'])->middleware('permission:project.assign');
    Route::delete('projects/{id}/members/{memberId}', [ProjectController::class, 'removeMember'])->middleware('permission:project.assign');
    Route::get('projects/{id}/comments', [ProjectController::class, 'comments'])->middleware('permission:project.read');
    Route::post('projects/{id}/comments', [ProjectController::class, 'addComment'])->middleware('permission:project.comment');
    Route::delete('projects/{id}/comments/{commentId}', [ProjectController::class, 'deleteComment'])->middleware('permission:project.comment');

    Route::get('tasks/columns', [TaskController::class, 'columns'])->middleware('permission:task.read');
    Route::get('tasks/board', [TaskController::class, 'board'])->middleware('permission:task.read');
    Route::get('tasks', [TaskController::class, 'index'])->middleware('permission:task.read');
    Route::post('tasks', [TaskController::class, 'store'])->middleware('permission:task.create');
    Route::get('tasks/sprints', [TaskController::class, 'sprints'])->middleware('permission:task.read');
    Route::get('tasks/{id}', [TaskController::class, 'show'])->middleware('permission:task.read');
    Route::match(['put', 'patch'], 'tasks/{id}', [TaskController::class, 'update'])->middleware('permission:task.update');
    Route::post('tasks/{id}/move', [TaskController::class, 'move'])->middleware('permission:task.move');
    Route::delete('tasks/{id}', [TaskController::class, 'destroy'])->middleware('permission:task.delete');
    Route::post('tasks/{id}/checklist', [TaskController::class, 'addChecklistItem'])->middleware('permission:task.update');
    Route::patch('tasks/{id}/checklist/{itemId}', [TaskController::class, 'updateChecklistItem'])->middleware('permission:task.update');
    Route::delete('tasks/{id}/checklist/{itemId}', [TaskController::class, 'deleteChecklistItem'])->middleware('permission:task.update');
    Route::post('tasks/{id}/dependencies', [TaskController::class, 'addDependency'])->middleware('permission:task.update');
    Route::delete('tasks/{id}/dependencies/{blockerId}', [TaskController::class, 'removeDependency'])->middleware('permission:task.update');
    // Watching is the caller's own choice, so reading the task is enough.
    Route::post('tasks/{id}/watch', [TaskController::class, 'watch'])->middleware('permission:task.read');
    Route::delete('tasks/{id}/watch', [TaskController::class, 'unwatch'])->middleware('permission:task.read');
    Route::get('tasks/{id}/comments', [TaskController::class, 'comments'])->middleware('permission:task.read');
    Route::post('tasks/{id}/comments', [TaskController::class, 'addComment'])->middleware('permission:task.comment');

    Route::prefix('hr')->group(function () {
        Route::get('departments', [DepartmentController::class, 'index'])->middleware('permission:employee.read');
        Route::post('departments', [DepartmentController::class, 'store'])->middleware('permission:employee.update');
        Route::patch('departments/{id}', [DepartmentController::class, 'update'])->middleware('permission:employee.update');
        Route::delete('departments/{id}', [DepartmentController::class, 'destroy'])->middleware('permission:employee.update');

        // Literal routes before employees/{id}.
        Route::get('employees/skills', [EmployeeController::class, 'skills'])->middleware('permission:employee.read');
        // employee.delete is re-checked inside for the delete action.
        Route::post('employees/bulk', [EmployeeController::class, 'bulk'])->middleware('permission:employee.update');
        Route::get('employees', [EmployeeController::class, 'index'])->middleware('permission:employee.read');
        Route::post('employees', [EmployeeController::class, 'store'])->middleware('permission:employee.create');
        Route::get('employees/{id}', [EmployeeController::class, 'show'])->middleware('permission:employee.read');
        Route::match(['put', 'patch'], 'employees/{id}', [EmployeeController::class, 'update'])->middleware('permission:employee.update');
        Route::delete('employees/{id}', [EmployeeController::class, 'destroy'])->middleware('permission:employee.delete');
        Route::get('employees/{id}/timeline', [EmployeeController::class, 'timeline'])->middleware('permission:employee.read');
        // project.read is re-checked inside: project names are not HR data.
        Route::get('employees/{id}/projects', [EmployeeController::class, 'projects'])->middleware('permission:employee.read');
        Route::get('employees/{id}/feedback', [EmployeeController::class, 'feedback'])->middleware('permission:employee.read');
        Route::post('employees/{id}/feedback', [EmployeeController::class, 'addFeedback'])->middleware('permission:employee.feedback');
        Route::delete('employees/{id}/feedback/{feedbackId}', [EmployeeController::class, 'deleteFeedback'])->middleware('permission:employee.feedback');
        Route::get('employees/{id}/reviews', [EmployeeController::class, 'reviews'])->middleware('permission:employee.review');
        Route::post('employees/{id}/reviews', [EmployeeController::class, 'addReview'])->middleware('permission:employee.review');
    });

    // Performance: who may see a goal or a review form is decided inside (owner, manager, reviewer, HR).
    Route::prefix('performance')->group(function () {
        Route::get('goals', [PerformanceController::class, 'goals'])->middleware('permission:performance.read');
        Route::post('goals', [PerformanceController::class, 'storeGoal'])->middleware('permission:performance.read');
        Route::get('goals/{id}', [PerformanceController::class, 'showGoal'])->middleware('permission:performance.read');
        Route::patch('goals/{id}', [PerformanceController::class, 'updateGoal'])->middleware('permission:performance.read');
        Route::delete('goals/{id}', [PerformanceController::class, 'destroyGoal'])->middleware('permission:performance.read');
        Route::post('goals/{id}/checkins', [PerformanceController::class, 'checkin'])->middleware('permission:performance.read');
        Route::get('reviews/mine', [PerformanceController::class, 'myForms'])->middleware('permission:performance.read');
        Route::get('reviews/about-me', [PerformanceController::class, 'aboutMe'])->middleware('permission:performance.read');
        Route::get('reviews/{id}', [PerformanceController::class, 'showForm'])->middleware('permission:performance.read');
        Route::patch('reviews/{id}', [PerformanceController::class, 'saveForm'])->middleware('permission:performance.read');
        Route::post('reviews/{id}/submit', [PerformanceController::class, 'submitForm'])->middleware('permission:performance.read');
        Route::get('cycles', [PerformanceController::class, 'cycles'])->middleware('permission:performance.manage');
        Route::post('cycles', [PerformanceController::class, 'storeCycle'])->middleware('permission:performance.manage');
        Route::patch('cycles/{id}', [PerformanceController::class, 'updateCycle'])->middleware('permission:performance.manage');
        Route::post('cycles/{id}/open', [PerformanceController::class, 'openCycle'])->middleware('permission:performance.manage');
        Route::post('cycles/{id}/close', [PerformanceController::class, 'closeCycle'])->middleware('permission:performance.manage');
        Route::get('cycles/{id}/forms', [PerformanceController::class, 'cycleForms'])->middleware('permission:performance.manage');
        Route::post('cycles/{id}/peers', [PerformanceController::class, 'addPeer'])->middleware('permission:performance.manage');
    });

    Route::prefix('recruitment')->group(function () {
        // Interviewers: only their own interviews (recruiters may also cancel/no-show, checked inside).
        Route::get('interviews/mine', [RecruitmentController::class, 'myInterviews'])->middleware('permission:recruitment.interview');
        Route::patch('interviews/{id}', [RecruitmentController::class, 'updateInterview'])->middleware('permission:recruitment.interview');
        Route::get('requisitions', [RecruitmentController::class, 'requisitions'])->middleware('permission:recruitment.manage');
        Route::post('requisitions', [RecruitmentController::class, 'storeRequisition'])->middleware('permission:recruitment.manage');
        Route::get('requisitions/{id}', [RecruitmentController::class, 'showRequisition'])->middleware('permission:recruitment.manage');
        Route::patch('requisitions/{id}', [RecruitmentController::class, 'updateRequisition'])->middleware('permission:recruitment.manage');
        Route::get('candidates', [RecruitmentController::class, 'candidates'])->middleware('permission:recruitment.manage');
        Route::post('candidates', [RecruitmentController::class, 'storeCandidate'])->middleware('permission:recruitment.manage');
        Route::get('candidates/{id}', [RecruitmentController::class, 'showCandidate'])->middleware('permission:recruitment.manage');
        Route::patch('candidates/{id}', [RecruitmentController::class, 'updateCandidate'])->middleware('permission:recruitment.manage');
        Route::delete('candidates/{id}', [RecruitmentController::class, 'destroyCandidate'])->middleware('permission:recruitment.manage');
        Route::post('candidates/{id}/interviews', [RecruitmentController::class, 'scheduleInterview'])->middleware('permission:recruitment.manage');
        Route::post('candidates/{id}/offers', [RecruitmentController::class, 'createOffer'])->middleware('permission:recruitment.manage');
        Route::post('candidates/{id}/hire', [RecruitmentController::class, 'hire'])->middleware('permission:recruitment.manage');
        Route::post('offers/{id}/{action}', [RecruitmentController::class, 'offerAction'])->whereIn('action', ['extend', 'accept', 'decline', 'revoke'])->middleware('permission:recruitment.manage');
    });

    Route::prefix('settings')->group(function () {
        Route::get('modules', [SettingsController::class, 'modules'])->middleware('permission:settings.modules');
        Route::put('modules/{module}', [SettingsController::class, 'setModule'])->middleware('permission:settings.modules');
        Route::post('custom-fields', [SettingsController::class, 'storeField'])->middleware('permission:settings.fields');
        Route::patch('custom-fields/{id}', [SettingsController::class, 'updateField'])->middleware('permission:settings.fields');
        Route::delete('custom-fields/{id}', [SettingsController::class, 'destroyField'])->middleware('permission:settings.fields');
        Route::get('api-keys', [SettingsController::class, 'apiKeys'])->middleware('permission:settings.apikeys');
        Route::post('api-keys', [SettingsController::class, 'createApiKey'])->middleware('permission:settings.apikeys');
        Route::delete('api-keys/{id}', [SettingsController::class, 'revokeApiKey'])->middleware('permission:settings.apikeys');
        Route::get('permission-catalog', [SettingsController::class, 'catalog'])->middleware('permission:settings.apikeys');
    });

    Route::prefix('workplace')->group(function () {
        Route::get('assets', [WorkplaceController::class, 'assets'])->middleware('permission:workplace.asset.manage');
        Route::post('assets', [WorkplaceController::class, 'storeAsset'])->middleware('permission:workplace.asset.manage');
        Route::get('assets/{id}', [WorkplaceController::class, 'showAsset'])->middleware('permission:workplace.asset.manage');
        Route::patch('assets/{id}', [WorkplaceController::class, 'updateAsset'])->middleware('permission:workplace.asset.manage');
        Route::delete('assets/{id}', [WorkplaceController::class, 'destroyAsset'])->middleware('permission:workplace.asset.manage');
        Route::post('assets/{id}/assign', [WorkplaceController::class, 'assign'])->middleware('permission:workplace.asset.manage');
        Route::post('assets/{id}/return', [WorkplaceController::class, 'returnAsset'])->middleware('permission:workplace.asset.manage');
        Route::post('announcements', [WorkplaceController::class, 'storeAnnouncement'])->middleware('permission:workplace.announcement.manage');
        Route::patch('announcements/{id}', [WorkplaceController::class, 'updateAnnouncement'])->middleware('permission:workplace.announcement.manage');
        Route::post('announcements/{id}/publish', [WorkplaceController::class, 'publishAnnouncement'])->middleware('permission:workplace.announcement.manage');
        Route::delete('announcements/{id}', [WorkplaceController::class, 'destroyAnnouncement'])->middleware('permission:workplace.announcement.manage');
        Route::post('policies', [WorkplaceController::class, 'storePolicy'])->middleware('permission:workplace.policy.manage');
        Route::patch('policies/{id}', [WorkplaceController::class, 'updatePolicy'])->middleware('permission:workplace.policy.manage');
        Route::post('policies/{id}/publish', [WorkplaceController::class, 'publishPolicy'])->middleware('permission:workplace.policy.manage');
        Route::delete('policies/{id}', [WorkplaceController::class, 'destroyPolicy'])->middleware('permission:workplace.policy.manage');
        Route::get('expenses', [WorkplaceController::class, 'expenses'])->middleware('permission:workplace.expense.submit');
        Route::post('expenses', [WorkplaceController::class, 'storeExpense'])->middleware('permission:workplace.expense.submit');
        Route::get('expenses/{id}', [WorkplaceController::class, 'showExpense'])->middleware('permission:workplace.expense.submit');
        Route::delete('expenses/{id}', [WorkplaceController::class, 'destroyExpense'])->middleware('permission:workplace.expense.submit');
        Route::post('expenses/{id}/items', [WorkplaceController::class, 'addExpenseItem'])->middleware('permission:workplace.expense.submit');
        Route::delete('expenses/{id}/items/{itemId}', [WorkplaceController::class, 'removeExpenseItem'])->middleware('permission:workplace.expense.submit');
        Route::post('expenses/{id}/submit', [WorkplaceController::class, 'submitExpense'])->middleware('permission:workplace.expense.submit');
        Route::post('expenses/{id}/{decision}', [WorkplaceController::class, 'decideExpense'])->whereIn('decision', ['approve', 'reject', 'reimburse'])->middleware('permission:workplace.expense.approve');
    });

    // Reports: every run also re-checks the dataset's own permission.
    Route::prefix('reports')->group(function () {
        Route::get('datasets', [ReportController::class, 'datasets'])->middleware('permission:report.read');
        Route::get('dashboard', [ReportController::class, 'dashboard'])->middleware('permission:report.read');
        Route::post('preview', [ReportController::class, 'preview'])->middleware('permission:report.manage');
        Route::get('/', [ReportController::class, 'index'])->middleware('permission:report.read');
        Route::post('/', [ReportController::class, 'store'])->middleware('permission:report.manage');
        Route::get('{id}', [ReportController::class, 'show'])->middleware('permission:report.read');
        Route::patch('{id}', [ReportController::class, 'update'])->middleware('permission:report.manage');
        Route::delete('{id}', [ReportController::class, 'destroy'])->middleware('permission:report.manage');
        Route::post('{id}/run', [ReportController::class, 'run'])->middleware('permission:report.read');
        Route::get('{id}/export', [ReportController::class, 'export'])->middleware('permission:report.read');
        Route::post('{id}/pin', [ReportController::class, 'pin'])->middleware('permission:report.read');
        Route::delete('{id}/pin', [ReportController::class, 'unpin'])->middleware('permission:report.read');
    });

    Route::prefix('workflows')->group(function () {
        Route::get('available', [WorkflowController::class, 'available'])->middleware('permission:workflow.request');
        Route::get('requests', [WorkflowController::class, 'requests'])->middleware('permission:workflow.request');
        Route::post('requests', [WorkflowController::class, 'start'])->middleware('permission:workflow.request');
        Route::get('definitions', [WorkflowController::class, 'definitions'])->middleware('permission:workflow.manage');
        Route::post('definitions', [WorkflowController::class, 'storeDefinition'])->middleware('permission:workflow.manage');
        Route::get('definitions/{id}', [WorkflowController::class, 'showDefinition'])->middleware('permission:workflow.manage');
        Route::patch('definitions/{id}', [WorkflowController::class, 'updateDefinition'])->middleware('permission:workflow.manage');
        Route::delete('definitions/{id}', [WorkflowController::class, 'destroyDefinition'])->middleware('permission:workflow.manage');
    });

    Route::prefix('wbs')->group(function () {
        Route::get('plans', [WbsController::class, 'index'])->middleware('permission:wbs.read');
        Route::post('plans', [WbsController::class, 'store'])->middleware('permission:wbs.update');
        Route::get('plans/{id}', [WbsController::class, 'show'])->middleware('permission:wbs.read');
        Route::patch('plans/{id}', [WbsController::class, 'update'])->middleware('permission:wbs.update');
        Route::delete('plans/{id}', [WbsController::class, 'destroy'])->middleware('permission:wbs.update');
        Route::post('plans/{id}/milestones', [WbsController::class, 'storeMilestone'])->middleware('permission:wbs.update');
        Route::patch('plans/{id}/milestones/{milestoneId}', [WbsController::class, 'updateMilestone'])->middleware('permission:wbs.update');
        Route::delete('plans/{id}/milestones/{milestoneId}', [WbsController::class, 'destroyMilestone'])->middleware('permission:wbs.update');
        Route::post('plans/{id}/tasks', [WbsController::class, 'storeTask'])->middleware('permission:wbs.update');
        Route::patch('plans/{id}/tasks/{taskId}', [WbsController::class, 'updateTask'])->middleware('permission:wbs.update');
        Route::delete('plans/{id}/tasks/{taskId}', [WbsController::class, 'destroyTask'])->middleware('permission:wbs.update');
        Route::post('plans/{id}/dependencies', [WbsController::class, 'storeDependency'])->middleware('permission:wbs.update');
        Route::delete('plans/{id}/dependencies/{dependencyId}', [WbsController::class, 'destroyDependency'])->middleware('permission:wbs.update');
        Route::post('plans/{id}/submit', [WbsController::class, 'submit'])->middleware('permission:wbs.update');
        Route::post('plans/{id}/{decision}', [WbsController::class, 'decide'])->whereIn('decision', ['approve', 'reject'])->middleware('permission:wbs.approve');
        Route::post('plans/{id}/reopen', [WbsController::class, 'reopen'])->middleware('permission:wbs.approve');
    });

    // Payroll: everyone with payroll.payslip.read sees their own issued payslips; the rest is payroll admin.
    Route::prefix('payroll')->group(function () {
        Route::get('payslips', [PayrollController::class, 'payslips'])->middleware('permission:payroll.payslip.read');
        Route::get('payslips/{id}', [PayrollController::class, 'showPayslip'])->middleware('permission:payroll.payslip.read');
        Route::get('components', [PayrollController::class, 'components'])->middleware('permission:payroll.manage');
        Route::post('components', [PayrollController::class, 'storeComponent'])->middleware('permission:payroll.manage');
        Route::patch('components/{id}', [PayrollController::class, 'updateComponent'])->middleware('permission:payroll.manage');
        Route::delete('components/{id}', [PayrollController::class, 'destroyComponent'])->middleware('permission:payroll.manage');
        Route::get('compensations', [PayrollController::class, 'compensations'])->middleware('permission:payroll.manage');
        Route::post('compensations', [PayrollController::class, 'storeCompensation'])->middleware('permission:payroll.manage');
        Route::get('runs', [PayrollController::class, 'runs'])->middleware('permission:payroll.manage');
        Route::post('runs', [PayrollController::class, 'storeRun'])->middleware('permission:payroll.manage');
        Route::get('runs/{id}', [PayrollController::class, 'showRun'])->middleware('permission:payroll.manage');
        Route::patch('runs/{id}', [PayrollController::class, 'updateRun'])->middleware('permission:payroll.manage');
        Route::post('runs/{id}/calculate', [PayrollController::class, 'calculate'])->middleware('permission:payroll.manage');
        Route::post('runs/{id}/cancel', [PayrollController::class, 'cancel'])->middleware('permission:payroll.manage');
        Route::post('runs/{id}/approve', [PayrollController::class, 'approve'])->middleware('permission:payroll.approve');
        Route::post('runs/{id}/paid', [PayrollController::class, 'markPaid'])->middleware('permission:payroll.approve');
    });

    // Skills & learning: a learning plan is the owner's, their manager's or HR's (checked inside).
    Route::prefix('learning')->group(function () {
        Route::get('items', [LearningController::class, 'items'])->middleware('permission:learning.read');
        Route::post('items', [LearningController::class, 'store'])->middleware('permission:learning.read');
        Route::patch('items/{id}', [LearningController::class, 'update'])->middleware('permission:learning.read');
        Route::delete('items/{id}', [LearningController::class, 'destroy'])->middleware('permission:learning.read');
        Route::get('roles', [LearningController::class, 'roles'])->middleware('permission:learning.read');
        Route::post('roles', [LearningController::class, 'storeRole'])->middleware('permission:learning.manage');
        Route::patch('roles/{id}', [LearningController::class, 'updateRole'])->middleware('permission:learning.manage');
        Route::delete('roles/{id}', [LearningController::class, 'destroyRole'])->middleware('permission:learning.manage');
        Route::get('employees/{id}/skills', [LearningController::class, 'employeeSkills'])->middleware('permission:learning.read');
        Route::post('employees/{id}/endorse', [LearningController::class, 'endorse'])->middleware('permission:learning.read');
        Route::post('employees/{id}/unendorse', [LearningController::class, 'unendorse'])->middleware('permission:learning.read');
        Route::get('employees/{id}/gaps', [LearningController::class, 'gaps'])->middleware('permission:learning.read');
        Route::put('employees/{id}/role', [LearningController::class, 'assignRole'])->middleware('permission:learning.manage');
    });

    // Timesheets: everyone sees their own; other people's need timesheet.approve (checked inside).
    Route::prefix('timesheets')->group(function () {
        Route::get('week', [TimesheetController::class, 'week'])->middleware('permission:timesheet.read');
        Route::put('week', [TimesheetController::class, 'saveWeek'])->middleware('permission:timesheet.create');
        Route::get('entries', [TimesheetController::class, 'entries'])->middleware('permission:timesheet.read');
        Route::get('summary', [TimesheetController::class, 'summary'])->middleware('permission:timesheet.read');
        Route::get('approvals/pending', [TimesheetController::class, 'pending'])->middleware('permission:timesheet.approve');
        Route::post('entries', [TimesheetController::class, 'addEntry'])->middleware('permission:timesheet.create');
        Route::patch('entries/{entryId}', [TimesheetController::class, 'updateEntry'])->middleware('permission:timesheet.update');
        Route::delete('entries/{entryId}', [TimesheetController::class, 'deleteEntry'])->middleware('permission:timesheet.update');
        Route::get('/', [TimesheetController::class, 'index'])->middleware('permission:timesheet.read');
        Route::get('{id}', [TimesheetController::class, 'show'])->middleware('permission:timesheet.read');
        Route::post('{id}/submit', [TimesheetController::class, 'submit'])->middleware('permission:timesheet.submit');
        Route::post('{id}/recall', [TimesheetController::class, 'recall'])->middleware('permission:timesheet.submit');
        Route::post('{id}/approve', [TimesheetController::class, 'approve'])->middleware('permission:timesheet.approve');
        Route::post('{id}/reject', [TimesheetController::class, 'reject'])->middleware('permission:timesheet.approve');
        Route::post('{id}/comments', [TimesheetController::class, 'comment'])->middleware('permission:timesheet.comment');
    });

    // Billing: workspace invoices to CRM companies. Money is integer cents + currency.
    Route::prefix('billing')->group(function () {
        Route::get('summary', [InvoiceController::class, 'summary'])->middleware('permission:billing.invoice.read');
        Route::get('invoices', [InvoiceController::class, 'index'])->middleware('permission:billing.invoice.read');
        Route::post('invoices', [InvoiceController::class, 'store'])->middleware('permission:billing.invoice.create');
        Route::get('invoices/{id}', [InvoiceController::class, 'show'])->middleware('permission:billing.invoice.read');
        Route::patch('invoices/{id}', [InvoiceController::class, 'update'])->middleware('permission:billing.invoice.create');
        Route::delete('invoices/{id}', [InvoiceController::class, 'destroy'])->middleware('permission:billing.invoice.delete');
        Route::post('invoices/{id}/duplicate', [InvoiceController::class, 'duplicate'])->middleware('permission:billing.invoice.create');
        Route::post('invoices/{id}/issue', [InvoiceController::class, 'issue'])->middleware('permission:billing.invoice.update');
        Route::post('invoices/{id}/void', [InvoiceController::class, 'void'])->middleware('permission:billing.invoice.update');
        Route::post('invoices/{id}/uncollectible', [InvoiceController::class, 'uncollectible'])->middleware('permission:billing.invoice.update');
        Route::post('invoices/{id}/payments', [InvoiceController::class, 'recordPayment'])->middleware('permission:billing.payment.create');
        Route::post('payments/{paymentId}/refund', [InvoiceController::class, 'refundPayment'])->middleware('permission:billing.payment.update');
        Route::post('invoices/{id}/credit-notes', [InvoiceController::class, 'addCreditNote'])->middleware('permission:billing.credit_note.create');
        Route::post('credit-notes/{creditNoteId}/void', [InvoiceController::class, 'voidCreditNote'])->middleware('permission:billing.credit_note.update');
    });

    // Leave: everyone sees their own; other people's need leave.request.approve or leave.policy.update (checked inside).
    Route::prefix('leave')->group(function () {
        Route::get('types', [LeaveController::class, 'types'])->middleware('permission:leave.request.read');
        Route::post('types', [LeaveController::class, 'storeType'])->middleware('permission:leave.policy.update');
        Route::patch('types/{id}', [LeaveController::class, 'updateType'])->middleware('permission:leave.policy.update');
        Route::delete('types/{id}', [LeaveController::class, 'destroyType'])->middleware('permission:leave.policy.update');
        Route::get('holidays', [LeaveController::class, 'holidays'])->middleware('permission:leave.request.read');
        Route::post('holidays', [LeaveController::class, 'storeHoliday'])->middleware('permission:leave.policy.update');
        Route::delete('holidays/{id}', [LeaveController::class, 'destroyHoliday'])->middleware('permission:leave.policy.update');
        Route::get('balances', [LeaveController::class, 'balances'])->middleware('permission:leave.request.read');
        Route::get('balances/all', [LeaveController::class, 'allBalances'])->middleware('permission:leave.policy.update');
        Route::put('balances', [LeaveController::class, 'setBalance'])->middleware('permission:leave.policy.update');
        Route::post('balances/allocate', [LeaveController::class, 'allocateYear'])->middleware('permission:leave.policy.update');
        Route::post('balances/{id}/adjust', [LeaveController::class, 'adjustBalance'])->middleware('permission:leave.policy.update');
        Route::get('calendar', [LeaveController::class, 'calendar'])->middleware('permission:leave.request.read');
        Route::get('requests/pending', [LeaveController::class, 'pending'])->middleware('permission:leave.request.approve');
        Route::post('requests/quote', [LeaveController::class, 'quote'])->middleware('permission:leave.request.create');
        Route::get('requests', [LeaveController::class, 'index'])->middleware('permission:leave.request.read');
        Route::post('requests', [LeaveController::class, 'store'])->middleware('permission:leave.request.create');
        Route::post('requests/{id}/cancel', [LeaveController::class, 'cancel'])->middleware('permission:leave.request.create');
        Route::post('requests/{id}/approve', [LeaveController::class, 'approve'])->middleware('permission:leave.request.approve');
        Route::post('requests/{id}/reject', [LeaveController::class, 'reject'])->middleware('permission:leave.request.approve');
    });

    // Attendance: own records; the team view and corrections need attendance.record.approve.
    Route::prefix('attendance')->group(function () {
        Route::get('month', [AttendanceController::class, 'month'])->middleware('permission:attendance.record.read');
        Route::get('today', [AttendanceController::class, 'today'])->middleware('permission:attendance.record.read');
        Route::post('check-in', [AttendanceController::class, 'checkIn'])->middleware('permission:attendance.record.create');
        Route::post('check-out', [AttendanceController::class, 'checkOut'])->middleware('permission:attendance.record.create');
        Route::get('team', [AttendanceController::class, 'team'])->middleware('permission:attendance.record.approve');
        Route::get('regularizations/pending', [AttendanceController::class, 'pendingRegularizations'])->middleware('permission:attendance.record.approve');
        Route::get('regularizations', [AttendanceController::class, 'regularizations'])->middleware('permission:attendance.record.read');
        Route::post('regularizations', [AttendanceController::class, 'requestRegularization'])->middleware('permission:attendance.record.create');
        Route::post('regularizations/{id}/approve', [AttendanceController::class, 'approveRegularization'])->middleware('permission:attendance.record.approve');
        Route::post('regularizations/{id}/reject', [AttendanceController::class, 'rejectRegularization'])->middleware('permission:attendance.record.approve');
    });

    // Help desk: reporters see their own tickets; agents (help.update) see and triage all.
    Route::prefix('help')->group(function () {
        Route::get('categories', [TicketController::class, 'categories'])->middleware('permission:help.read');
        Route::post('categories', [TicketController::class, 'storeCategory'])->middleware('permission:help.update');
        Route::patch('categories/{id}', [TicketController::class, 'updateCategory'])->middleware('permission:help.update');
        Route::delete('categories/{id}', [TicketController::class, 'destroyCategory'])->middleware('permission:help.update');
        Route::get('tickets/stats', [TicketController::class, 'stats'])->middleware('permission:help.read');
        Route::post('tickets/bulk', [TicketController::class, 'bulk'])->middleware('permission:help.update');
        Route::get('tickets', [TicketController::class, 'index'])->middleware('permission:help.read');
        Route::post('tickets', [TicketController::class, 'store'])->middleware('permission:help.create');
        Route::get('tickets/{id}', [TicketController::class, 'show'])->middleware('permission:help.read');
        Route::patch('tickets/{id}', [TicketController::class, 'update'])->middleware('permission:help.update');
        Route::post('tickets/{id}/comments', [TicketController::class, 'comment'])->middleware('permission:help.comment');
    });

    Route::prefix('crm')->group(function () {
        // Activities: also trimmed to the record types the caller can read.
        Route::get('activities', [ActivityController::class, 'index'])->middleware('permission:crm.activity.read');
        Route::post('activities', [ActivityController::class, 'store'])->middleware('permission:crm.activity.create');
        Route::patch('activities/{id}', [ActivityController::class, 'update'])->middleware('permission:crm.activity.read');
        Route::delete('activities/{id}', [ActivityController::class, 'destroy'])->middleware('permission:crm.activity.read');

        // CSV import: preview → dry run → commit, plus the import history. Export: the list's filters as CSV.
        foreach (['leads' => 'lead', 'contacts' => 'contact', 'companies' => 'company'] as $plural => $entity) {
            Route::get("{$plural}/export", [ExportController::class, 'export'])->defaults('entity', $entity)
                ->middleware(["permission:crm.{$entity}.export", 'throttle:20,1']);
            Route::prefix("{$plural}/import")->middleware("permission:crm.{$entity}.import")->group(function () use ($entity) {
                Route::post('preview', [ImportController::class, 'preview'])->defaults('entity', $entity);
                Route::post('validate', [ImportController::class, 'dryRun'])->defaults('entity', $entity);
                Route::post('commit', [ImportController::class, 'commit'])->defaults('entity', $entity)->middleware('throttle:10,1');
                Route::get('jobs', [ImportController::class, 'index'])->defaults('entity', $entity);
                Route::get('jobs/{id}', [ImportController::class, 'show'])->defaults('entity', $entity);
            });
        }

        // Leads
        Route::get('leads', [LeadController::class, 'index'])->middleware('permission:crm.lead.read');
        Route::post('leads', [LeadController::class, 'store'])->middleware('permission:crm.lead.create');
        Route::get('leads/{id}', [LeadController::class, 'show'])->middleware('permission:crm.lead.read');
        Route::match(['put', 'patch'], 'leads/{id}', [LeadController::class, 'update'])->middleware('permission:crm.lead.update');
        Route::post('leads/{id}/convert', [LeadController::class, 'convert'])->middleware('permission:crm.lead.update');
        Route::delete('leads/{id}', [LeadController::class, 'destroy'])->middleware('permission:crm.lead.delete');

        // Contacts
        Route::get('contacts', [ContactController::class, 'index'])->middleware('permission:crm.contact.read');
        Route::post('contacts', [ContactController::class, 'store'])->middleware('permission:crm.contact.create');
        Route::get('contacts/{id}', [ContactController::class, 'show'])->middleware('permission:crm.contact.read');
        Route::match(['put', 'patch'], 'contacts/{id}', [ContactController::class, 'update'])->middleware('permission:crm.contact.update');
        Route::delete('contacts/{id}', [ContactController::class, 'destroy'])->middleware('permission:crm.contact.delete');

        // Companies
        Route::get('companies', [CompanyController::class, 'index'])->middleware('permission:crm.company.read');
        Route::post('companies', [CompanyController::class, 'store'])->middleware('permission:crm.company.create');
        Route::get('companies/{id}', [CompanyController::class, 'show'])->middleware('permission:crm.company.read');
        Route::get('companies/{id}/contacts', [CompanyController::class, 'contacts'])->middleware('permission:crm.company.read');
        Route::match(['put', 'patch'], 'companies/{id}', [CompanyController::class, 'update'])->middleware('permission:crm.company.update');
        Route::delete('companies/{id}', [CompanyController::class, 'destroy'])->middleware('permission:crm.company.delete');
    });
});
