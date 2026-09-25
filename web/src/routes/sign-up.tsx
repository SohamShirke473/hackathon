import { SignUp } from "@clerk/react";

export function SignUpRoute() {
  return (
    <div className="flex justify-center pt-10">
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
    </div>
  );
}
