import { redirect } from 'next/navigation';

/** Plans and payments now live on the Customers page. */
export default function Page() {
  redirect('/console/customers?view=VERIFY');
}
