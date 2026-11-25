import { redirect } from 'next/navigation';

export default async function TasksPage() {
  redirect('/departments/my');
}
