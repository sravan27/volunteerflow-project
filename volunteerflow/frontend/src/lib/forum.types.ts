export type AuthorType = 'volunteer' | 'organization_member';
export type PostType   = 'discussion' | 'question' | 'announcement' | 'resource';
export type PostStatus = 'active' | 'locked' | 'pending_review' | 'removed';
export type VoteValue  = 1 | -1;

export interface ForumAuthor {
  authorUserId : string;
  authorOrgId  : string | null;
  authorType   : AuthorType;
  authorName   : string;
  authorRole   : string | null;
  orgName      : string | null;
  isVerifiedOrg: boolean;
}

export interface Community {
  id          : string;
  name        : string;
  slug        : string;
  description : string | null;
  icon        : string | null;
  visibility  : 'public' | 'members_only';
  allowedRoles: string[];
  rules       : string | null;
  isActive    : boolean;
  postCount   : number;
  createdAt   : string;
  updatedAt   : string;
}

export interface ForumPost extends ForumAuthor {
  id              : string;
  communityId     : string;
  title           : string;
  body            : string;
  postType        : PostType;
  status          : PostStatus;
  voteScore       : number;
  commentCount    : number;
  tags            : string[];
  externalLink    : string | null;
  relatedEventId  : string | null;
  moderationReason: string | null;
  createdAt       : string;
  updatedAt       : string;
}

export interface ForumComment extends ForumAuthor {
  id              : string;
  postId          : string;
  parentCommentId : string | null;
  body            : string;
  status          : 'active' | 'pending_review' | 'removed';
  voteScore       : number;
  createdAt       : string;
  updatedAt       : string;
}

export interface UserVotes {
  [targetId: string]: VoteValue;
}

export interface PostDetailResponse {
  post    : ForumPost;
  comments: ForumComment[];
  userVotes: UserVotes;
}
