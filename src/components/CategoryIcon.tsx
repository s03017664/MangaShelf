import React from 'react';
import {
  Coffee,
  Compass,
  Crown,
  Flame,
  Ghost,
  Heart,
  Rocket,
  Sparkles,
  Star,
  Tag,
} from 'lucide-react';
import type { CategoryIconId } from '../types';

interface CategoryIconProps {
  icon?: CategoryIconId;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({ icon = 'tag', className = 'h-3.5 w-3.5' }) => {
  switch (icon) {
    case 'heart':
      return <Heart className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'ghost':
      return <Ghost className={className} />;
    case 'rocket':
      return <Rocket className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'tag':
    default:
      return <Tag className={className} />;
  }
};
