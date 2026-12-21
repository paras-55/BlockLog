declare global {
  namespace Express {
    interface Request {
      apiUser?: {
        id: string;
        timezone: string;
      };
      user?: {
        id: string;
        email: string;
        timezone: string;
      };
    }
  }
}

export {};
