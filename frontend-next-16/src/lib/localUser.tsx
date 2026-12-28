"use client";

/**
 * Self-hosted build: there is no login. A single static local user is always
 * "signed in". This provides a `useUser()` hook with the usual shape,
 * so existing call sites keep working unchanged.
 *
 * The id "testUserId" is what the older self-hosted (develop) build stored
 * all user data under, so existing databases keep working.
 */

export interface LocalUser {
  sub: string;
  name: string;
  nickname: string;
  email: string;
  picture?: string;
  [key: string]: any;
}

export const LOCAL_USER_ID = "testUserId";

export const LOCAL_USER: LocalUser = {
  sub: LOCAL_USER_ID,
  name: "testUserName",
  nickname: "testUserName",
  email: "user@localhost",
  picture: undefined,
};


const noop = async () => undefined;

const RESULT = {
  user: LOCAL_USER,
  isLoading: false as boolean,
  error: undefined as Error | undefined,
  invalidate: noop,
  checkSession: noop,
};

export function useUser() {
  return RESULT;
}
