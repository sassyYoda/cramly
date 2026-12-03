import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2Icon } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { errorMessage } from "@/lib/api";

const loginSchema = z.object({
  name: z.string().optional(),
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(60, "Keep it under 60 characters"),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters"),
});

type FormValues = z.infer<typeof loginSchema>;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { user, loading, login, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const isSignup = mode === "signup";
  const from = (location.state as { from?: string } | null)?.from ?? "/dashboard";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(isSignup ? signupSchema : loginSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  if (!loading && user && !isSubmitting) {
    return <Navigate to={from} replace />;
  }

  const onSubmit = async (values: FormValues) => {
    setFormError(null);
    try {
      if (isSignup) {
        await signup(values.name ?? "", values.email, values.password);
      } else {
        await login(values.email, values.password);
      }
      navigate(from, { replace: true });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  };

  return (
    <div className="mx-auto w-full max-w-sm py-8">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">{isSignup ? "Create your account" : "Welcome back"}</h1>
          </CardTitle>
          <CardDescription>
            {isSignup ? "Sign up to start building decks." : "Log in to get back to your decks."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
            {isSignup && (
              <FormField id="name" label="Name" error={errors.name?.message}>
                <Input
                  id="name"
                  autoComplete="name"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "name-error" : undefined}
                  {...register("name")}
                />
              </FormField>
            )}
            <FormField id="email" label="Email" error={errors.email?.message}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "email-error" : undefined}
                {...register("email")}
              />
            </FormField>
            <FormField
              id="password"
              label="Password"
              error={errors.password?.message}
              hint={isSignup ? "At least 8 characters." : undefined}
            >
              <Input
                id="password"
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? "password-error" : isSignup ? "password-hint" : undefined}
                {...register("password")}
              />
            </FormField>
            {formError && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {isSignup ? "Sign up" : "Log in"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            {isSignup ? "Already have an account? " : "New to Cramly? "}
            <Link
              to={isSignup ? "/login" : "/signup"}
              state={location.state}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {isSignup ? "Log in" : "Sign up"}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
