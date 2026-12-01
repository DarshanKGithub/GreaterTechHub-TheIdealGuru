import Link from "@/components/site-link";
import { AccountShell, buttonClass } from "@/components/account-ui";
import { PageBack } from "@/components/page-back";

export default function NotFound() {
  return (
    <>
      <PageBack />
      <AccountShell title="Page not found">
        <p className="text-slate-700">Check the address or return to the homepage.</p>
        <Link className={buttonClass + " inline-block"} href="/">Go to homepage</Link>
      </AccountShell>
    </>
  );
}
