import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  EyeOff,
  QrCode,
  ChevronDown,
} from 'lucide-react';
import { Button, Input, AppLogo, ThemeToggle } from '../../../components/ui';
import { InstallAppButton } from '../../../components/common/InstallAppButton';
import { authApi } from '../api/authApi';
import { useAuthStore } from '../../../store/useAuthStore';
import { useBrandStore } from '../../../store/useBrandStore';
import { ROUTES } from '../../../constants/routes';

const COUNTRY_CODES = [
  { code: '+91', label: '🇮🇳 +91 (India)', minDigits: 10, maxDigits: 10, placeholder: '9876543210' },
  { code: '+1', label: '🇺🇸 +1 (US / Canada)', minDigits: 10, maxDigits: 10, placeholder: '4155550199' },
  { code: '+44', label: '🇬🇧 +44 (UK)', minDigits: 10, maxDigits: 11, placeholder: '7911123456' },
  { code: '+971', label: '🇦🇪 +971 (UAE)', minDigits: 9, maxDigits: 9, placeholder: '501234567' },
  { code: '+65', label: '🇸🇬 +65 (Singapore)', minDigits: 8, maxDigits: 8, placeholder: '81234567' },
  { code: '+61', label: '🇦🇺 +61 (Australia)', minDigits: 9, maxDigits: 9, placeholder: '412345678' },
  { code: '+49', label: '🇩🇪 +49 (Germany)', minDigits: 10, maxDigits: 11, placeholder: '15123456789' },
  { code: '+33', label: '🇫🇷 +33 (France)', minDigits: 9, maxDigits: 9, placeholder: '612345678' },
];

const registerSchema = z
  .object({
    name: z.string().min(2, 'Name must be at least 2 characters'),
    email: z.string().email('Please enter a valid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    countryCode: z.string().optional(),
    phone: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const rawPhone = (data.phone || '').trim();
    if (!rawPhone) return; // Phone is optional

    if (!/^\d+$/.test(rawPhone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'Phone number must contain digits only',
      });
      return;
    }

    const country = COUNTRY_CODES.find((c) => c.code === data.countryCode) || COUNTRY_CODES[0];
    if (rawPhone.length < country.minDigits || rawPhone.length > country.maxDigits) {
      const expected =
        country.minDigits === country.maxDigits
          ? `${country.minDigits} digits`
          : `${country.minDigits}–${country.maxDigits} digits`;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: `Phone number for ${country.code} must be ${expected}`,
      });
    }
  });

type RegisterFormData = z.infer<typeof registerSchema>;

export const RegisterForm: React.FC = () => {
  const navigate = useNavigate();
  const setAuth = useAuthStore((state) => state.setAuth);
  const { appName } = useBrandStore();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      countryCode: '+91',
      phone: '',
    },
  });

  const selectedCountryCode = watch('countryCode') || '+91';
  const selectedCountry =
    COUNTRY_CODES.find((c) => c.code === selectedCountryCode) || COUNTRY_CODES[0];

  const onSubmit = async (data: RegisterFormData) => {
    try {
      setServerError(null);
      const response = await authApi.register({
        name: data.name,
        email: data.email,
        password: data.password,
        countryCode: data.countryCode || undefined,
        phone: data.phone || undefined,
      });
      try {
        sessionStorage.removeItem('instadine_quick_setup_dismissed');
      } catch {}
      setAuth(response);
      navigate(ROUTES.QUICK_SETUP);
    } catch (err: any) {
      setServerError(err.message || 'Registration failed. Please try again.');
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex bg-bg text-text transition-colors">
      {/* LEFT PANEL: Solid primary background on desktop */}
      <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-12 bg-primary text-on-primary overflow-hidden">
        {/* Large faint QR decoration (~12% opacity) */}
        <div
          className="absolute -bottom-16 -right-16 text-on-primary pointer-events-none select-none opacity-12"
          aria-hidden="true"
        >
          <QrCode size={380} strokeWidth={1.2} />
        </div>

        {/* Top: Logo with on-primary text */}
        <div className="relative z-10">
          <AppLogo size="md" whiteLogo />
        </div>

        {/* Center: Large heading and benefit bullets */}
        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="font-hero text-[40px] font-bold leading-tight tracking-tight text-on-primary">
            Turn every table into a storefront.
          </h2>

          <div className="space-y-4 pt-2">
            <div className="flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-primary-soft text-primary-soft-text shrink-0 mt-2" />
              <span className="text-sm sm:text-base text-on-primary/90 leading-relaxed">
                Contactless QR menus for every branch
              </span>
            </div>

            <div className="flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-primary-soft text-primary-soft-text shrink-0 mt-2" />
              <span className="text-sm sm:text-base text-on-primary/90 leading-relaxed">
                Live orders straight to your kitchen
              </span>
            </div>

            <div className="flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-primary-soft text-primary-soft-text shrink-0 mt-2" />
              <span className="text-sm sm:text-base text-on-primary/90 leading-relaxed">
                Payments that go directly to you
              </span>
            </div>
          </div>
        </div>

        {/* Small footer line */}
        <div className="relative z-10 text-xs text-on-primary/75">
          © {new Date().getFullYear()} {appName}. Multi-restaurant storefront platform.
        </div>
      </div>

      {/* RIGHT PANEL: bg color, max-width 400px form. Phones: top-aligned so the form stays put when the keyboard opens; md+: vertically centered */}
      <div className="w-full lg:w-1/2 flex flex-col justify-start md:justify-between px-4 py-4 sm:p-10 relative bg-bg min-h-[100dvh] min-w-0">
        {/* Top bar with mobile logo & theme toggle */}
        <div className="flex items-center justify-between w-full">
          <div className="lg:hidden">
            <AppLogo size="md" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <InstallAppButton variant="icon" />
            <ThemeToggle />
          </div>
        </div>

        {/* Centered Form Area (max-width 400px) */}
        <div className="w-full max-w-[400px] mx-auto md:my-auto pt-8 pb-6 md:py-6">
          <div className="mb-6">
            <h1 className="text-[28px] font-semibold text-text tracking-tight">
              Create an owner account
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-1">
              Start managing your restaurant branches and digital storefronts.
            </p>
          </div>

          {/* Error Banner */}
          {serverError && (
            <div className="mb-4 p-3 rounded-[8px] bg-danger/10 border border-danger/25 text-danger text-xs flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Input
              label="Full Name"
              placeholder="e.g. Mario Rossi"
              required
              autoComplete="name"
              error={errors.name?.message}
              {...register('name')}
            />

            <Input
              label="Email Address"
              type="email"
              placeholder="owner@restaurant.com"
              required
              autoComplete="email"
              error={errors.email?.message}
              {...register('email')}
            />

            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Minimum 6 characters"
              required
              autoComplete="new-password"
              error={errors.password?.message}
              suffixElement={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="w-10 h-10 -mr-2 flex items-center justify-center text-muted hover:text-text transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
              {...register('password')}
            />

            {/* Phone with Country Code Selector */}
            <div className="flex flex-col gap-1.5 w-full text-left">
              <label className="text-xs sm:text-sm font-medium text-text tracking-tight">
                Phone Number (Optional)
              </label>
              <div className="flex items-start gap-2">
                {/* Shows just the flag and code; the full country list opens on tap */}
                <div className="relative shrink-0 w-[104px] h-[44px] [&:focus-within>div]:border-primary [&:focus-within>div]:ring-2 [&:focus-within>div]:ring-primary/20">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 px-3 rounded-[8px] border border-border bg-surface text-text text-sm font-semibold flex items-center justify-between gap-1 pointer-events-none"
                  >
                    <span className="truncate">
                      {(selectedCountry.label || selectedCountryCode).replace(/\s*\(.*\)\s*$/, '')}
                    </span>
                    <ChevronDown className="w-4 h-4 text-muted shrink-0" />
                  </div>
                <select
                  {...register('countryCode', {
                    onChange: (e) => {
                      const nextCountry =
                        COUNTRY_CODES.find((c) => c.code === e.target.value) || COUNTRY_CODES[0];
                      const currentPhone = watch('phone') || '';
                      if (currentPhone.length > nextCountry.maxDigits) {
                        setValue('phone', currentPhone.slice(0, nextCountry.maxDigits), {
                          shouldValidate: true,
                        });
                      }
                    },
                  })}
                  aria-label="Country code"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                </div>

                <div className="flex-1 min-w-0">
                  <Input
                    placeholder={selectedCountry.placeholder}
                    type="tel"
                    inputMode="numeric"
                    maxLength={selectedCountry.maxDigits}
                    error={errors.phone?.message}
                    {...register('phone', {
                      onChange: (e) => {
                        const digitsOnly = e.target.value
                          .replace(/\D/g, '')
                          .slice(0, selectedCountry.maxDigits);
                        setValue('phone', digitsOnly, { shouldValidate: true });
                      },
                    })}
                  />
                </div>
              </div>
            </div>

            <div className="pt-1">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isSubmitting}
              >
                Create account
              </Button>
            </div>
          </form>

          {/* Navigation to Sign In */}
          <div className="mt-6 pt-4 border-t border-border text-center">
            <p className="text-xs sm:text-sm text-muted">
              Already have an owner account?{' '}
              <Link
                to="/login"
                className="font-semibold text-primary hover:underline"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>

        {/* Mobile footer line */}
        <div className="mt-auto md:mt-0 text-center text-xs text-muted lg:hidden">
          © {new Date().getFullYear()} {appName}
        </div>
      </div>
    </div>
  );
};
