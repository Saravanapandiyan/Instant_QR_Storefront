import React, { useState, useEffect, useId, useRef, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Tag, ArrowRight, AlertCircle, Utensils } from 'lucide-react';
import { Button, Input, Sheet } from '../../../components/ui';
import type { Category } from '../api/menu-api';
import type { Restaurant } from '@instant-qr/shared-types';

const categorySchema = z.object({
  restaurantId: z.string().min(1, 'Please select a restaurant concept'),
  name: z.string().min(2, 'Category name must be at least 2 characters long'),
  description: z.string().optional(),
});

type CategoryFormValues = z.infer<typeof categorySchema>;

interface CategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurants?: Restaurant[];
  restaurantId?: string;
  defaultRestaurantId?: string;
  initialData?: Category | null;
  onSubmit: (data: { restaurantId: string; name: string; description?: string }) => Promise<any>;
}

export const CategoryModal: React.FC<CategoryModalProps> = ({
  isOpen,
  onClose,
  restaurants = [],
  restaurantId,
  defaultRestaurantId,
  initialData,
  onSubmit,
}) => {
  const [serverError, setServerError] = useState<string | null>(null);
  const isEditing = Boolean(initialData);
  const formId = useId();

  const effectiveDefaultRestId =
    defaultRestaurantId || restaurantId || (restaurants[0]?.id ?? '');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      restaurantId: effectiveDefaultRestId,
      name: '',
      description: '',
    },
  });

  // Stable close handler for Sheet (it refocuses its panel when onClose changes).
  const closeRef = useRef(onClose);
  closeRef.current = isSubmitting ? () => {} : onClose;
  const handleSheetClose = useCallback(() => closeRef.current(), []);

  const selectedRestaurantId = watch('restaurantId');
  const selectedRestaurant = (restaurants || []).find((r) => r.id === selectedRestaurantId);

  useEffect(() => {
    if (isOpen) {
      setServerError(null);
      if (initialData) {
        reset({
          restaurantId: initialData.restaurantId,
          name: initialData.name,
          description: initialData.description || '',
        });
      } else {
        reset({
          restaurantId: effectiveDefaultRestId,
          name: '',
          description: '',
        });
      }
    }
  }, [isOpen, initialData, effectiveDefaultRestId, reset]);

  if (!isOpen) return null;

  const onFormSubmit = async (values: CategoryFormValues) => {
    setServerError(null);
    try {
      await onSubmit({
        restaurantId: values.restaurantId,
        name: values.name.trim(),
        description: values.description?.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setServerError(err.message || 'Failed to save menu category.');
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={handleSheetClose}
      title={isEditing ? 'Edit Category' : 'New Menu Category'}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isSubmitting}
            onClick={onClose}
            className="h-11 md:h-10"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            isLoading={isSubmitting}
            icon={<ArrowRight size={15} />}
            className="h-11 md:h-10 flex-1 md:flex-none"
          >
            {isEditing ? 'Save Changes' : 'Create Category'}
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 rounded-[8px] bg-primary-soft text-primary-soft-text flex items-center justify-center shrink-0">
          <Tag size={18} />
        </div>
        <p className="text-xs text-muted">
          {selectedRestaurant
            ? `For brand "${selectedRestaurant.name}"`
            : 'Organize dishes into sections on your digital menu.'}
        </p>
      </div>

      <form id={formId} onSubmit={handleSubmit(onFormSubmit)} className="space-y-4" noValidate>
        {serverError && (
          <div className="p-3 rounded-[8px] bg-danger/10 border border-danger/25 text-danger text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        {/* Restaurant Concept / Brand Dropdown */}
        <div className="space-y-1">
          <label className="block text-xs font-medium text-text">
            Restaurant Brand <span className="text-danger">*</span>
          </label>
          <div className="relative">
            <select
              className="w-full px-3 py-2 min-h-10 md:min-h-0 rounded-[8px] border border-border bg-surface text-text text-xs focus:outline-none focus:border-primary cursor-pointer"
              disabled={isEditing}
              {...register('restaurantId')}
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          {errors.restaurantId?.message && (
            <p className="text-[11px] text-danger mt-1">{errors.restaurantId.message}</p>
          )}
        </div>

        <Input
          label="Category Name"
          placeholder="e.g. Starters, Main Course, Breads, Drinks"
          required
          error={errors.name?.message}
          {...register('name')}
        />

        <Input
          label="Description (Optional)"
          placeholder="e.g. Freshly baked tandoori breads and rotis"
          error={errors.description?.message}
          {...register('description')}
        />
      </form>
    </Sheet>
  );
};
