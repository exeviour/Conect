import {
  Archive,
  Baby,
  BatteryCharging,
  BookOpen,
  Box,
  Car,
  Cpu,
  Dumbbell,
  Footprints,
  Gamepad2,
  Gift,
  Hammer,
  Heart,
  Home,
  KeyRound,
  Music,
  Package,
  Palette,
  PawPrint,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sofa,
  Trees,
  UserCheck,
  Utensils,
  Watch,
  Wrench,
  Briefcase,
} from 'lucide-react';

interface IconMapProps {
  iconKey?: string;
  className?: string;
  strokeWidth?: number;
}

export function CategoryIcon({ iconKey = 'package', className = 'w-5 h-5', strokeWidth = 1.75 }: IconMapProps) {
  const props = { className, strokeWidth };
  switch (iconKey) {
    case 'car':
      return <Car {...props} />;
    case 'home':
      return <Home {...props} />;
    case 'shirt':
      return <Shirt {...props} />;
    case 'shoppingBag':
      return <ShoppingBag {...props} />;
    case 'userCheck':
      return <UserCheck {...props} />;
    case 'sofa':
      return <Sofa {...props} />;
    case 'smartphone':
      return <Smartphone {...props} />;
    case 'archive':
      return <Archive {...props} />;
    case 'palette':
      return <Palette {...props} />;
    case 'baby':
      return <Baby {...props} />;
    case 'book':
      return <BookOpen {...props} />;
    case 'wrench':
      return <Wrench {...props} />;
    case 'hammer':
      return <Hammer {...props} />;
    case 'gift':
      return <Gift {...props} />;
    case 'package':
      return <Package {...props} />;
    case 'heart':
      return <Heart {...props} />;
    case 'utensils':
      return <Utensils {...props} />;
    case 'watch':
      return <Watch {...props} />;
    case 'bag':
      return <Briefcase {...props} />;
    case 'box':
      return <Box {...props} />;
    case 'music':
      return <Music {...props} />;
    case 'trees':
      return <Trees {...props} />;
    case 'paw':
      return <PawPrint {...props} />;
    case 'key':
      return <KeyRound {...props} />;
    case 'dumbbell':
      return <Dumbbell {...props} />;
    case 'gamepad':
      return <Gamepad2 {...props} />;
    case 'cpu':
      return <Cpu {...props} />;
    case 'footprints':
      return <Footprints {...props} />;
    case 'battery':
      return <BatteryCharging {...props} />;
    default:
      return <Package {...props} />;
  }
}
