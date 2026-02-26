import "express";

declare global {
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface User {
      id: string;
      provider: "github";
      username?: string;
      displayName?: string;
      profileUrl?: string;
    }
  }
}

