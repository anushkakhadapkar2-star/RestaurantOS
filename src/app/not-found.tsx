import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function GlobalNotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#f7f8f9] px-4 text-center">
      <div className="max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-xs">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#d92323]">
          404 · Not Found
        </p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-gray-900">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-gray-500">
          The page you requested does not exist on this application.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-[#d92323] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#b91c1c]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Home
        </Link>
      </div>
    </div>
  );
}
