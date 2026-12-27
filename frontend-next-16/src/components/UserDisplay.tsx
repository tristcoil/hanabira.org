"use client";

import { useUser } from "@/lib/localUser";

export default function UserDisplay({ hideIdentity = false }: { hideIdentity?: boolean }) {
  const { user } = useUser();




  return (
    <div className="px-2 py-0.5">
      <div className="flex flex-col">
        <span className="text-[11px] font-semibold text-primary dark:text-white truncate">
          {hideIdentity ? '••••••' : user.name}
        </span>
      </div>
    </div>
  );
}
