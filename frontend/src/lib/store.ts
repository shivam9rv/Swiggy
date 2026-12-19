import { create } from "zustand";
import { clearSession, getStoredUser, setSession } from "./api";

type User = { id: string; full_name: string; roles: string[]; email?: string | null; phone?: string | null };

type AuthState = {
  user: User | null;
  hydrated: boolean;
  hydrate: () => void;
  login: (token: string, user: User) => void;
  logout: () => void;
};

export const useAuth = create<AuthState>((set) => ({
  user: null,
  hydrated: false,
  hydrate: () => set({ user: getStoredUser<User>(), hydrated: true }),
  login: (token, user) => {
    setSession(token, user);
    set({ user });
  },
  logout: () => {
    clearSession();
    set({ user: null });
  },
}));

type LocState = {
  cityId: string | null;
  cityName: string;
  setCity: (id: string, name: string) => void;
};

export const useLocationStore = create<LocState>((set) => ({
  cityId: null,
  cityName: "Bengaluru",
  setCity: (id, name) => set({ cityId: id, cityName: name }),
}));
