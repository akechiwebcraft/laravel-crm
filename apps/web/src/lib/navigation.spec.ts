import { branchOf, permissionForPath } from './navigation';

describe('branchOf', () => {
  it('recognizes the three branch prefixes', () => {
    expect(branchOf('/portal')).toBe('portal');
    expect(branchOf('/portal/projects')).toBe('portal');
    expect(branchOf('/admin/anything')).toBe('admin');
    expect(branchOf('/app/anything')).toBe('app');
  });

  it('returns null for marketing (unbranched) paths', () => {
    expect(branchOf('/pricing')).toBeNull();
    expect(branchOf('/')).toBeNull();
  });
});

describe('permissionForPath', () => {
  it('requires project.read for /portal/projects and its sub-paths', () => {
    expect(permissionForPath('/portal/projects')).toBe('project.read');
    expect(permissionForPath('/portal/projects/anything')).toBe('project.read');
  });

  it('requires timesheet.read for /portal/timesheets and its sub-paths', () => {
    expect(permissionForPath('/portal/timesheets')).toBe('timesheet.read');
    expect(permissionForPath('/portal/timesheets/anything')).toBe('timesheet.read');
  });

  it('requires task.read for /portal/tasks and its sub-paths', () => {
    expect(permissionForPath('/portal/tasks')).toBe('task.read');
    expect(permissionForPath('/portal/tasks/anything')).toBe('task.read');
  });

  it('requires project.request (not project.read) for /portal/project-requests and its sub-paths', () => {
    expect(permissionForPath('/portal/project-requests')).toBe('project.request');
    expect(permissionForPath('/portal/project-requests/anything')).toBe('project.request');
  });

  it('requires timesheet.read for /portal/calendar and its sub-paths (same key as /portal/timesheets)', () => {
    expect(permissionForPath('/portal/calendar')).toBe('timesheet.read');
    expect(permissionForPath('/portal/calendar/anything')).toBe('timesheet.read');
  });

  it('leaves the still-unguarded portal routes unguarded', () => {
    expect(permissionForPath('/portal/dashboard')).toBeUndefined();
    expect(permissionForPath('/portal/notifications')).toBeUndefined();
    expect(permissionForPath('/portal/notes')).toBeUndefined();
  });

  it('returns undefined outside any branch', () => {
    expect(permissionForPath('/pricing')).toBeUndefined();
  });

  it('does not match a sibling route that merely shares the prefix as a substring', () => {
    // Regression: a bare `startsWith('/portal/projects')` would incorrectly
    // require project.read for a route like '/portal/projectsomething' too.
    expect(permissionForPath('/portal/projectsomething')).toBeUndefined();
    expect(permissionForPath('/portal/timesheetsomething')).toBeUndefined();
    expect(permissionForPath('/portal/tasksomething')).toBeUndefined();
    expect(permissionForPath('/portal/calendarsomething')).toBeUndefined();
  });

  it('does not confuse /portal/project-requests with the /portal/projects rule', () => {
    // Regression: '/project-requests' shares the '/projects' prefix as a
    // literal substring ('/project'), but the boundary check requires the
    // next character to be '/' or end-of-string, so '-requests' correctly
    // fails to match the '/projects' rule.
    expect(permissionForPath('/portal/project-requests')).toBe('project.request');
    expect(permissionForPath('/portal/project-requests')).not.toBe('project.read');
  });
});
