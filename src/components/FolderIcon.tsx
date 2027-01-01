import React from 'react';
import {
  Archive,
  BookOpen,
  Compass,
  Folder,
  Heart,
  Image,
  Layers,
  Library,
  Sparkles,
  Star,
} from 'lucide-react';
import type { FolderIconId } from '../types';

interface FolderIconProps {
  icon?: FolderIconId;
  className?: string;
}

export const FolderIcon: React.FC<FolderIconProps> = ({
  icon = 'folder',
  className = 'h-4 w-4',
}) => {
  switch (icon) {
    case 'book-open':
      return <BookOpen className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'image':
      return <Image className={className} />;
    case 'library':
      return <Library className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'archive':
      return <Archive className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'folder':
    default:
      return <Folder className={className} />;
  }
};
