export interface AccountUser {
  id: string;
  username: string;
}

export interface AccountStatus {
  signedIn: boolean;
  user: AccountUser | null;
  /** LocalGPT address used for sign-in and AI. */
  endpoint: string;
  /** Signed in, but LocalGPT isn't running right now. */
  offline: boolean;
}

export interface AccountProbe {
  reachable: boolean;
  accountsExist: boolean;
  registrationOpen: boolean;
}
