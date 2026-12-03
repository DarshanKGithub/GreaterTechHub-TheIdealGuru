import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/site-link";
import { policies, policyLinks } from "@/features/policies/policy-drafts";

type Props = { params: Promise<{ policy: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return policyLinks.map(({ policy }) => ({ policy }));
}

async function getPolicy(params: Props["params"]) {
  const { policy } = await params;
  const link = policyLinks.find((item) => item.policy === policy);
  if (!link) notFound();
  return policies[link.policy];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title, summary } = await getPolicy(params);
  return {
    title: `${title} | The Ideal Guru`,
    description: summary,
    robots: { index: false, follow: false },
  };
}

export default async function PolicyPage({ params }: Props) {
  const { title, summary, sections } = await getPolicy(params);
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
      <h1 className="text-3xl font-bold tracking-tight text-brand-900 sm:text-4xl">{title}</h1>
      <p className="mt-3 text-lg text-slate-700">{summary}</p>
      <p className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        Approved preview. The policies take effect after publication. Business and contact details and the effective date are pending.
      </p>
      <div className="mt-8 space-y-8">
        {sections.map(({ heading, paragraphs, links }) => (
          <section key={heading} className="space-y-3 text-base leading-7 text-slate-700">
            <h2 className="text-xl font-semibold text-brand-900">{heading}</h2>
            {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {links && (
              <ul className="flex flex-wrap gap-x-5">
                {links.map(({ href, label }) => (
                  <li key={href}>
                    <Link href={href} className="inline-flex min-h-11 items-center text-brand-800 underline underline-offset-4">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
