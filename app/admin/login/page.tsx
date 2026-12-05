import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="auth">
      <div className="auth-card">
        <a href="/" className="brand"><span className="serif">Carriage House</span><small>ShedCrafters · Admin</small></a>
        <LoginForm />
      </div>
    </main>
  );
}
