<?php

/*
| Permission catalog (dialect: module.entity.action) and the system roles
| seeded into every tenant. Keys match the Node project's catalog so the two
| RBAC models stay interchangeable.
*/

return [
    'catalog' => [
        '*' => ['module' => 'system', 'description' => 'Every permission (owner / superadmin)'],
        'crm.*' => ['module' => 'crm', 'description' => 'Every CRM permission'],

        'crm.lead.read' => ['module' => 'crm', 'description' => 'View leads'],
        'crm.lead.create' => ['module' => 'crm', 'description' => 'Create leads'],
        'crm.lead.update' => ['module' => 'crm', 'description' => 'Edit and convert leads'],
        'crm.lead.delete' => ['module' => 'crm', 'description' => 'Delete leads'],
        'crm.lead.import' => ['module' => 'crm', 'description' => 'Import leads from a CSV file (creates, and can update matching ones)'],
        'crm.lead.export' => ['module' => 'crm', 'description' => 'Download leads as a CSV file'],

        'crm.contact.read' => ['module' => 'crm', 'description' => 'View contacts'],
        'crm.contact.create' => ['module' => 'crm', 'description' => 'Create contacts'],
        'crm.contact.update' => ['module' => 'crm', 'description' => 'Edit contacts'],
        'crm.contact.delete' => ['module' => 'crm', 'description' => 'Delete contacts'],
        'crm.contact.import' => ['module' => 'crm', 'description' => 'Import contacts from a CSV file (creates, and can update matching ones)'],
        'crm.contact.export' => ['module' => 'crm', 'description' => 'Download contacts as a CSV file'],

        'crm.company.read' => ['module' => 'crm', 'description' => 'View companies'],
        'crm.company.create' => ['module' => 'crm', 'description' => 'Create companies'],
        'crm.company.update' => ['module' => 'crm', 'description' => 'Edit companies'],
        'crm.company.delete' => ['module' => 'crm', 'description' => 'Delete companies'],
        'crm.company.import' => ['module' => 'crm', 'description' => 'Import companies from a CSV file (creates, and can update matching ones)'],
        'crm.company.export' => ['module' => 'crm', 'description' => 'Download companies as a CSV file'],

        'crm.activity.read' => ['module' => 'crm', 'description' => 'See calls, meetings, notes and follow-ups on records you can see'],
        'crm.activity.create' => ['module' => 'crm', 'description' => 'Log activities and schedule follow-ups'],
        'crm.activity.update' => ['module' => 'crm', 'description' => 'Mark anyone\'s follow-ups done or reopen them (authors always edit their own)'],
        'crm.activity.delete' => ['module' => 'crm', 'description' => 'Delete anyone\'s activities (authors always delete their own)'],

        'sales.*' => ['module' => 'sales', 'description' => 'Every sales permission'],
        'sales.read' => ['module' => 'sales', 'description' => 'View deals and the pipeline'],
        'sales.create' => ['module' => 'sales', 'description' => 'Create deals'],
        'sales.update' => ['module' => 'sales', 'description' => 'Edit deals, move stages, add notes'],
        'sales.delete' => ['module' => 'sales', 'description' => 'Delete deals'],

        'project.*' => ['module' => 'project', 'description' => 'Every project permission'],
        'project.read' => ['module' => 'project', 'description' => 'View projects'],
        'project.create' => ['module' => 'project', 'description' => 'Create projects'],
        'project.update' => ['module' => 'project', 'description' => 'Edit projects'],
        'project.delete' => ['module' => 'project', 'description' => 'Delete projects'],
        'project.assign' => ['module' => 'project', 'description' => 'Manage project members'],
        'project.comment' => ['module' => 'project', 'description' => 'Comment on projects'],
        'project.request' => ['module' => 'project', 'description' => 'View project requests and the ones waiting on a decision'],

        'task.*' => ['module' => 'task', 'description' => 'Every task permission'],
        'task.read' => ['module' => 'task', 'description' => 'View tasks'],
        'task.create' => ['module' => 'task', 'description' => 'Create tasks'],
        'task.update' => ['module' => 'task', 'description' => 'Edit tasks and checklists'],
        'task.move' => ['module' => 'task', 'description' => 'Move tasks across the board'],
        'task.delete' => ['module' => 'task', 'description' => 'Delete tasks'],
        'task.comment' => ['module' => 'task', 'description' => 'Comment on tasks'],

        'employee.*' => ['module' => 'employee', 'description' => 'Every HR permission'],
        'employee.read' => ['module' => 'employee', 'description' => 'View the employee directory, profiles and feedback'],
        'employee.create' => ['module' => 'employee', 'description' => 'Add employees'],
        'employee.update' => ['module' => 'employee', 'description' => 'Edit employees, manage departments, bulk changes'],
        'employee.delete' => ['module' => 'employee', 'description' => 'Remove employees'],
        'employee.review' => ['module' => 'employee', 'description' => 'View and write performance reviews'],
        'employee.feedback' => ['module' => 'employee', 'description' => 'Give feedback to colleagues'],

        'timesheet.*' => ['module' => 'timesheet', 'description' => 'Every timesheet permission'],
        'timesheet.read' => ['module' => 'timesheet', 'description' => 'View your own timesheets'],
        'timesheet.create' => ['module' => 'timesheet', 'description' => 'Log time'],
        'timesheet.update' => ['module' => 'timesheet', 'description' => 'Edit and remove your own time entries'],
        'timesheet.submit' => ['module' => 'timesheet', 'description' => 'Submit and recall your own timesheets'],
        'timesheet.approve' => ['module' => 'timesheet', 'description' => "View everyone's timesheets and approve or reject them"],
        'timesheet.comment' => ['module' => 'timesheet', 'description' => 'Comment on timesheets you can see'],

        'help.*' => ['module' => 'help', 'description' => 'Every help-desk permission'],
        'help.read' => ['module' => 'help', 'description' => 'View tickets you reported'],
        'help.create' => ['module' => 'help', 'description' => 'Open tickets'],
        'help.comment' => ['module' => 'help', 'description' => 'Reply on tickets you can see'],
        'help.update' => ['module' => 'help', 'description' => 'Agent: see every ticket, triage, assign, internal notes, categories'],

        'billing.*' => ['module' => 'billing', 'description' => 'Every billing permission'],
        'billing.invoice.read' => ['module' => 'billing', 'description' => 'View invoices, payments and credit notes'],
        'billing.invoice.create' => ['module' => 'billing', 'description' => 'Create and edit draft invoices'],
        'billing.invoice.update' => ['module' => 'billing', 'description' => 'Issue, void and write off invoices'],
        'billing.invoice.delete' => ['module' => 'billing', 'description' => 'Delete draft invoices'],
        'billing.payment.create' => ['module' => 'billing', 'description' => 'Record payments against invoices'],
        'billing.payment.update' => ['module' => 'billing', 'description' => 'Refund recorded payments'],
        'billing.credit_note.create' => ['module' => 'billing', 'description' => 'Issue credit notes against invoices'],
        'billing.credit_note.update' => ['module' => 'billing', 'description' => 'Void credit notes'],

        'leave.*' => ['module' => 'leave', 'description' => 'Every leave permission'],
        'leave.request.read' => ['module' => 'leave', 'description' => 'View your own leave, balances, holidays and who is out'],
        'leave.request.create' => ['module' => 'leave', 'description' => 'Request and cancel your own leave'],
        'leave.request.approve' => ['module' => 'leave', 'description' => "View everyone's leave and approve or reject it"],
        'leave.policy.update' => ['module' => 'leave', 'description' => 'Manage leave types, holidays and balances'],

        'attendance.*' => ['module' => 'attendance', 'description' => 'Every attendance permission'],
        'attendance.record.read' => ['module' => 'attendance', 'description' => 'View your own attendance'],
        'attendance.record.create' => ['module' => 'attendance', 'description' => 'Check in and out, request corrections'],
        'attendance.record.approve' => ['module' => 'attendance', 'description' => "View the team's attendance and decide corrections"],

        'kb.*' => ['module' => 'kb', 'description' => 'Every knowledge-base permission'],
        'kb.article.read' => ['module' => 'kb', 'description' => 'Read published help articles'],
        'kb.article.update' => ['module' => 'kb', 'description' => 'Write, publish and organise help articles'],

        'performance.*' => ['module' => 'performance', 'description' => 'Every performance permission'],
        'performance.read' => ['module' => 'performance', 'description' => "Your own and your direct reports' goals; write the reviews assigned to you"],
        'performance.manage' => ['module' => 'performance', 'description' => "HR: everyone's goals, run review cycles, read every review"],

        'recruitment.*' => ['module' => 'recruitment', 'description' => 'Every recruitment permission'],
        'recruitment.interview' => ['module' => 'recruitment', 'description' => 'See the interviews assigned to you and give feedback'],
        'recruitment.manage' => ['module' => 'recruitment', 'description' => 'Run openings, candidates, interviews, offers and hiring'],

        'learning.*' => ['module' => 'learning', 'description' => 'Every skills & learning permission'],
        'learning.read' => ['module' => 'learning', 'description' => 'Your learning plan, endorse colleagues, see roles and skill gaps'],
        'learning.manage' => ['module' => 'learning', 'description' => "Manage job roles and anyone's learning plan"],

        'payroll.*' => ['module' => 'payroll', 'description' => 'Every payroll permission'],
        'payroll.payslip.read' => ['module' => 'payroll', 'description' => 'View your own issued payslips'],
        'payroll.manage' => ['module' => 'payroll', 'description' => 'Pay components, compensation, payroll runs and every payslip'],
        'payroll.approve' => ['module' => 'payroll', 'description' => 'Approve payroll runs and mark them paid'],

        'wbs.*' => ['module' => 'wbs', 'description' => 'Every WBS permission'],
        'wbs.read' => ['module' => 'wbs', 'description' => 'View work breakdown plans'],
        'wbs.update' => ['module' => 'wbs', 'description' => 'Create and edit plans, submit them for approval'],
        'wbs.approve' => ['module' => 'wbs', 'description' => 'Approve or reject plans submitted by others; reopen approved plans'],

        'workflow.*' => ['module' => 'workflow', 'description' => 'Every workflow permission'],
        'workflow.request' => ['module' => 'workflow', 'description' => 'Start requests from active workflows'],
        'workflow.manage' => ['module' => 'workflow', 'description' => 'Design workflows and see every request'],

        'report.*' => ['module' => 'reporting', 'description' => 'Every reporting permission'],
        'report.read' => ['module' => 'reporting', 'description' => 'Run shared reports and pin them to a dashboard (each still needs the data permission)'],
        'report.manage' => ['module' => 'reporting', 'description' => 'Build and save reports'],
        'report.admin' => ['module' => 'reporting', 'description' => 'Edit or delete anyone else\'s reports'],

        'workplace.*' => ['module' => 'workplace', 'description' => 'Every workplace permission'],
        'workplace.expense.submit' => ['module' => 'workplace', 'description' => 'File expense claims'],
        'workplace.expense.approve' => ['module' => 'workplace', 'description' => 'Approve, reject and reimburse other people\'s expense claims'],
        'workplace.asset.manage' => ['module' => 'workplace', 'description' => 'Keep the asset register and assign assets'],
        'workplace.announcement.manage' => ['module' => 'workplace', 'description' => 'Write and publish announcements'],
        'workplace.policy.manage' => ['module' => 'workplace', 'description' => 'Write and publish workplace policies'],

        'identity.*' => ['module' => 'identity', 'description' => 'Every users & access permission'],
        'identity.user.read' => ['module' => 'identity', 'description' => 'See the workspace\'s members, invitations and roles'],
        'identity.user.invite' => ['module' => 'identity', 'description' => 'Invite people (only with roles you hold yourself)'],
        'identity.user.update' => ['module' => 'identity', 'description' => 'Change members\' roles and deactivate or reactivate them'],
        'identity.role.manage' => ['module' => 'identity', 'description' => 'Create, edit and delete custom roles'],

        'assistant.use' => ['module' => 'assistant', 'description' => 'Chat with the AI assistant about records you can already see'],

        'settings.*' => ['module' => 'settings', 'description' => 'Every workspace settings permission'],
        'settings.modules' => ['module' => 'settings', 'description' => 'Switch modules on and off for the workspace'],
        'settings.fields' => ['module' => 'settings', 'description' => 'Define custom fields on CRM records'],
        'settings.apikeys' => ['module' => 'settings', 'description' => 'Create and revoke API keys'],
    ],

    'system_roles' => [
        'owner' => ['name' => 'Owner', 'permissions' => ['*']],
        'admin' => ['name' => 'Admin', 'permissions' => ['crm.*', 'sales.*', 'project.*', 'task.*', 'employee.*', 'timesheet.*', 'help.*', 'billing.*', 'leave.*', 'attendance.*', 'kb.*', 'performance.*', 'recruitment.*', 'learning.*', 'payroll.*', 'wbs.*', 'workflow.*', 'report.*', 'workplace.*', 'settings.*', 'identity.*', 'assistant.use']],
        'member' => ['name' => 'Member', 'permissions' => [
            'crm.lead.read', 'crm.lead.create', 'crm.lead.update',
            'crm.contact.read', 'crm.contact.create', 'crm.contact.update',
            'crm.company.read', 'crm.company.create', 'crm.company.update',
            'crm.activity.read', 'crm.activity.create', 'crm.activity.update',
            'sales.read', 'sales.create', 'sales.update',
            'project.read', 'project.create', 'project.update', 'project.comment',
            'task.read', 'task.create', 'task.update', 'task.move', 'task.comment',
            // Performance reviews are private: members see the directory and
            // give feedback, but neither read nor write reviews.
            'employee.read', 'employee.feedback',
            // Members log and submit their own time; approving is for admins.
            'timesheet.read', 'timesheet.create', 'timesheet.update', 'timesheet.submit', 'timesheet.comment',
            // Members report issues and follow up on them; triage is for agents.
            'help.read', 'help.create', 'help.comment',
            // Members can see whether a customer has paid; money moves are for admins.
            'billing.invoice.read',
            // Members take leave and mark their own attendance; deciding is for admins.
            'leave.request.read', 'leave.request.create',
            'attendance.record.read', 'attendance.record.create',
            'kb.article.read',
            // Own goals and assigned reviews; interviews they are put on; own learning plan.
            'performance.read', 'recruitment.interview', 'learning.read',
            'payroll.payslip.read',
            'wbs.read', 'wbs.update', 'workflow.request', 'report.read', 'report.manage', 'workplace.expense.submit', 'assistant.use',
        ]],
        'viewer' => ['name' => 'Viewer', 'permissions' => [
            'crm.lead.read', 'crm.contact.read', 'crm.company.read', 'crm.activity.read',
            'sales.read', 'project.read', 'task.read', 'employee.read', 'timesheet.read', 'help.read', 'billing.invoice.read',
            'leave.request.read', 'attendance.record.read', 'kb.article.read', 'performance.read', 'learning.read', 'payroll.payslip.read', 'wbs.read', 'report.read', 'assistant.use',
        ]],
    ],
];
