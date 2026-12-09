import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  User as UserIcon,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  X,
  AlertCircle,
  CheckCircle2,
  Shield,
} from 'lucide-react';
import { Button, Input } from '../ui';
import { authApi } from '../../features/auth/api/authApi';
import { useAuthStore } from '../../store/useAuthStore';
import { reconnectOwnerSocket } from '../../lib/socket';
import { toast } from '../ui';
import type { User } from '@instant-qr/shared-types';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Which tab to open on */
  initialTab?: 'details' | 'security';
}

// 1. Profile Details Schema
const profileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters long'),
  email: z.string().email('Please enter a valid email address'),
  countryCode: z.string().optional(),
  phone: z.string().optional(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

// 2. Change Password Schema
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(6, 'New password must be at least 6 characters long'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New passwords do not match',
    path: ['confirmPassword'],
  });

type PasswordFormValues = z.infer<typeof passwordSchema>;

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose, initialTab = 'details' }) => {
  const { user, setUser } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'details' | 'security'>(initialTab);
  useEffect(() => {
    if (isOpen) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  const [profileServerError, setProfileServerError] = useState<string | null>(null);
  const [passwordServerError, setPasswordServerError] = useState<string | null>(null);

  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Form 1: Profile Details
  const {
    register: registerProfile,
    handleSubmit: handleSubmitProfile,
    reset: resetProfile,
    formState: { errors: profileErrors, isSubmitting: isProfileSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: '',
      email: '',
      countryCode: '+91',
      phone: '',
    },
  });

  // Form 2: Change Password
  const {
    register: registerPassword,
    handleSubmit: handleSubmitPassword,
    reset: resetPassword,
    formState: { errors: passwordErrors, isSubmitting: isPasswordSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  // Sync current user state
  useEffect(() => {
    if (isOpen && user) {
      setProfileServerError(null);
      setPasswordServerError(null);
      resetProfile({
        name: user.name || '',
        email: user.email || '',
        countryCode: user.countryCode || '+91',
        phone: user.phone || '',
      });
      resetPassword({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
    }
  }, [isOpen, user, resetProfile, resetPassword]);

  if (!isOpen) return null;

  const onProfileSubmit = async (values: ProfileFormValues) => {
    setProfileServerError(null);
    try {
      const updated = await authApi.updateProfile({
        name: values.name.trim(),
        email: values.email.trim(),
        countryCode: values.countryCode?.trim() || undefined,
        phone: values.phone?.trim() || undefined,
      });
      setUser(updated);
      toast.success('Profile details updated successfully!', 'Saved');
    } catch (err: any) {
      setProfileServerError(err.message || 'Failed to update profile.');
    }
  };

  const onPasswordSubmit = async (values: PasswordFormValues) => {
    setPasswordServerError(null);
    try {
      const res = await authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      // Keep this device signed in: older sign-ins end with the password change
      if (res?.accessToken) {
        useAuthStore.setState({ token: res.accessToken });
        reconnectOwnerSocket();
      }
      toast.success('Password changed successfully!', 'Security Updated');
      resetPassword({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
    } catch (err: any) {
      setPasswordServerError(err.message || 'Failed to change password.');
    }
  };

  // Width is set where the field is used (full width, or narrow for the country code)
  const fieldBase =
    'h-11 px-3 rounded-[10px] border border-border bg-surface text-text text-sm focus:outline-none focus:border-primary';
  const field = `w-full ${fieldBase}`;
  const passwordField = (
    label: string,
    show: boolean,
    toggle: () => void,
    placeholder: string,
    name: 'currentPassword' | 'newPassword' | 'confirmPassword',
    error?: string,
  ) => (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-text">
        {label} <span className="text-danger">*</span>
      </label>
      <div className="relative">
        <input type={show ? 'text' : 'password'} placeholder={placeholder} className={`${field} pr-11`} {...registerPassword(name)} />
        <button
          type="button"
          onClick={toggle}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-muted hover:text-text cursor-pointer"
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center md:p-4">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-backdrop backdrop-blur-xs" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="My profile"
        className="relative w-full md:max-w-lg bg-surface rounded-t-2xl md:rounded-[12px] border border-border shadow-2xl overflow-hidden z-10 flex flex-col max-h-[92dvh] md:max-h-[90dvh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 md:px-5 py-3 md:py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center font-bold text-sm shrink-0">
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-text">My profile</h2>
                <span className="px-1.5 py-0.5 rounded-[4px] bg-primary-soft text-primary-soft-text text-[10px] font-semibold uppercase">
                  {user?.role || 'Admin'}
                </span>
              </div>
              <p className="text-xs text-muted truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-2 shrink-0 rounded-xl flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 md:px-5 pt-3 shrink-0">
          <div role="tablist" aria-label="Profile" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-2 border border-border">
            {(
              [
                ['details', 'Details', <UserIcon key="u" size={15} />],
                ['security', 'Password', <Shield key="s" size={15} />],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={`min-h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === id ? 'bg-surface text-text shadow-xs border border-border' : 'text-muted hover:text-text'
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'details' ? (
          <form onSubmit={handleSubmitProfile(onProfileSubmit)} className="flex-1 min-h-0 flex flex-col" noValidate>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-5 py-4 space-y-4">
              {profileServerError && (
                <div className="p-3 rounded-[8px] bg-danger/10 border border-danger/25 text-danger text-xs flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{profileServerError}</span>
                </div>
              )}
              <Input label="Full Name" placeholder="e.g. Babu Store Owner" required error={profileErrors.name?.message} {...registerProfile('name')} />
              <Input label="Email Address" type="email" placeholder="e.g. babu@yopmail.com" required error={profileErrors.email?.message} {...registerProfile('email')} />
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-text">Phone Number</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="tel"
                    placeholder="+91"
                    aria-label="Country code"
                    className={`${fieldBase} w-20 shrink-0 text-center`}
                    {...registerProfile('countryCode')}
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="e.g. 9876543210"
                    aria-label="Phone number"
                    className={`${fieldBase} flex-1 min-w-0`}
                    {...registerProfile('phone')}
                  />
                </div>
                {profileErrors.phone?.message && <p className="text-[11px] text-danger">{profileErrors.phone.message}</p>}
              </div>
            </div>
            <div className="shrink-0 px-4 md:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-4 border-t border-border flex items-center gap-2 md:justify-end">
              <Button type="button" variant="ghost" size="md" onClick={onClose} className="flex-1 md:flex-none min-h-11 md:min-h-0 justify-center">
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isProfileSubmitting}
                icon={<CheckCircle2 size={15} />}
                className="flex-[2] md:flex-none min-h-11 md:min-h-0 justify-center"
              >
                Save
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitPassword(onPasswordSubmit)} className="flex-1 min-h-0 flex flex-col" noValidate>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-5 py-4 space-y-4">
              {passwordServerError && (
                <div className="p-3 rounded-[8px] bg-danger/10 border border-danger/25 text-danger text-xs flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{passwordServerError}</span>
                </div>
              )}
              {passwordField('Current Password', showCurrentPass, () => setShowCurrentPass(!showCurrentPass), 'Your current password', 'currentPassword', passwordErrors.currentPassword?.message)}
              {passwordField('New Password', showNewPass, () => setShowNewPass(!showNewPass), 'At least 6 characters', 'newPassword', passwordErrors.newPassword?.message)}
              {passwordField('Confirm New Password', showConfirmPass, () => setShowConfirmPass(!showConfirmPass), 'Type the new password again', 'confirmPassword', passwordErrors.confirmPassword?.message)}
            </div>
            <div className="shrink-0 px-4 md:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-4 border-t border-border flex items-center gap-2 md:justify-end">
              <Button type="button" variant="ghost" size="md" onClick={onClose} className="flex-1 md:flex-none min-h-11 md:min-h-0 justify-center">
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isPasswordSubmitting}
                icon={<Lock size={14} />}
                className="flex-[2] md:flex-none min-h-11 md:min-h-0 justify-center"
              >
                Change password
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
