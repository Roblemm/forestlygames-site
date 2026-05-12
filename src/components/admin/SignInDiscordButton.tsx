"use client";

import { signIn } from "next-auth/react";
import { useCallback, useState } from "react";

type SignInDiscordButtonProps = {
  disabled: boolean;
};

export function SignInDiscordButton({ disabled }: SignInDiscordButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onClick = useCallback(async () => {
    if (disabled || pending) return;
    setError(null);
    setPending(true);
    try {
      await signIn("discord", { callbackUrl: "/admin" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
      setPending(false);
    }
  }, [disabled, pending]);

  return (
    <div className="mt-8 space-y-3">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || pending}
        className={[
          "relative w-full cursor-pointer rounded-lg px-4 py-3.5 text-sm font-semibold text-white",
          "bg-[#5865F2] shadow-md shadow-[#5865F2]/25",
          "transition-[transform,background-color,box-shadow,opacity] duration-200 ease-out",
          "hover:bg-[#4752C4] hover:shadow-lg hover:shadow-[#4752C4]/30",
          "active:scale-[0.98] active:bg-[#3c45a5]",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80",
          "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#5865F2] disabled:hover:shadow-md disabled:active:scale-100",
        ].join(" ")}
      >
        {pending ? (
          <span className="inline-flex items-center justify-center gap-2">
            <span
              aria-hidden
              className="inline-block size-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
            />
            Opening Discord…
          </span>
        ) : (
          "Continue with Discord"
        )}
      </button>
      {error ? <p className="text-center text-sm text-red-400">{error}</p> : null}
    </div>
  );
}
