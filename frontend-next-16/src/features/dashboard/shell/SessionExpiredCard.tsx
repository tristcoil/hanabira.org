/** No API token could be had: the server did not answer, or refused the session. Retry asks again. */

import { ArrowPathIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";
import { card, secondaryBtn } from "../shared/ui";

interface Props {
  onRetry: () => void;
}

export default function SessionExpiredCard({ onRetry }: Props) {
  return (
    <section className={`${card} px-4 py-10 text-center sm:px-6`} aria-labelledby="dashboard-session" role="alert">
      <ExclamationCircleIcon className="mx-auto h-8 w-8 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
      <h2 id="dashboard-session" className="mt-3 text-lg font-medium text-gray-900 dark:text-[#eceff4]">
        Couldn&apos;t reach Hanabira
      </h2>
        <button type="button" onClick={onRetry} className={`${secondaryBtn} mt-5`}>
          <ArrowPathIcon className="h-4 w-4" aria-hidden="true" />
          Try again
        </button>
    </section>
  );
}
