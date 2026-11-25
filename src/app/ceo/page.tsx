import { redirect } from 'next/navigation';

export default async function CeoPage() {
  redirect('/admin/departments');
}
