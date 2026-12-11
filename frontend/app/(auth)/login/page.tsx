import { Suspense } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-white/70">Loading login...</div>}>
      <AuthScreen mode="login" />
    </Suspense>
  );
}
