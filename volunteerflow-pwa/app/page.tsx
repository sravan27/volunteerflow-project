import { redirect } from 'next/navigation';

// Root redirect → dashboard (or login via middleware)
export default function RootPage() {
  redirect('/dashboard');
}
