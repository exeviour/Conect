import { getPersonInitial } from '../utils/storage';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-12 h-12 text-lg',
  lg: 'w-16 h-16 text-2xl',
  xl: 'w-24 h-24 text-4xl',
};

export function Avatar({ name, src, size = 'md', className = '' }: AvatarProps) {
  const initial = getPersonInitial(name);
  const sizeClass = SIZE_CLASSES[size];

  if (src) {
    return (
      <span
        className={`relative inline-flex shrink-0 rounded-full overflow-hidden bg-[#1c7c0f] ${sizeClass} ${className}`}
      >
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#1c7c0f] text-white font-bold select-none ${sizeClass} ${className}`}
    >
      {initial}
    </span>
  );
}
