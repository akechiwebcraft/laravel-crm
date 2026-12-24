/**
 * Today's Tasks — tasks due today for the signed-in user.
 */
import Link from 'next/link';
import { ListTodo } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { loadTodaysTasks } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';
import { WidgetList } from '../widget-list';

export async function TodaysTasks() {
  const tasks = await loadTodaysTasks(6);

  return (
    <WidgetCard
      title="Today's tasks"
      icon={<ListTodo className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/tasks">All tasks</Link>
        </Button>
      }
    >
      {tasks.length === 0 ? (
        <WidgetEmpty
          icon={<ListTodo className="size-5" />}
          message="Nothing due today"
          hint="Tasks assigned to you and due today show here."
        />
      ) : (
        <WidgetList items={tasks} />
      )}
    </WidgetCard>
  );
}
