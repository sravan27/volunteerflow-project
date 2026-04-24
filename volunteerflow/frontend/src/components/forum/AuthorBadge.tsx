import { BadgeCheck } from 'lucide-react';
import type { ForumAuthor } from '@/lib/forum.types';

interface Props {
  author: Pick<ForumAuthor, 'authorName' | 'authorType' | 'orgName' | 'isVerifiedOrg'>;
  size?: 'sm' | 'md';
}

export default function AuthorBadge({ author, size = 'sm' }: Props) {
  const isOrg = author.authorType === 'organization_member';
  const name  = isOrg && author.orgName ? author.orgName : author.authorName;

  const textCls = size === 'md' ? 'text-sm' : 'text-xs';

  return (
    <span className={`inline-flex items-center gap-1 ${textCls} font-medium`}>
      <span className={isOrg ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-700 dark:text-neutral-300'}>
        {name}
      </span>
      {isOrg && author.isVerifiedOrg && (
        <BadgeCheck className="w-3.5 h-3.5 text-primary-500 dark:text-primary-400 shrink-0" aria-label="Verified organization" />
      )}
      <span className="text-neutral-400 dark:text-neutral-500 font-normal">
        · {isOrg ? 'Org Member' : 'Volunteer'}
      </span>
    </span>
  );
}
