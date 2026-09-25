import { SignIn } from "@clerk/react";

export function SignInRoute() {
  return (
    <div className="flex justify-center pt-10">
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
    </div>
  );
}
