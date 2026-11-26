import type { User } from "../auth/types";
import type { IconKind } from "../../shared/ui/components/icon";

export type PlatformView =
  | "home"
  | "lessons"
  | "words"
  | "my-cards"
  | "schedule"
  | "grammar"
  | "practice"
  | "teacher"
  | "admin"
  | "settings";

export type PlatformSection = {
  view: PlatformView;
  label: string;
  icon: IconKind;
  requiredPermissions: string[];
  showInNavigation: boolean;
  showOnHome: boolean;
  homeTitle?: string;
  homeDescription?: string;
  eyebrow: string;
  titleLead: string;
  titleAccent: string;
  description: string;
  placeholder?: {
    title: string;
    description: string;
  };
};

// This map is the single source for section copy, navigation, and UI visibility.
// TypeScript requires a definition for every PlatformView here.
export const platformSections: Record<PlatformView, PlatformSection> = {
  home: {
    view: "home",
    label: "Home",
    icon: "home",
    requiredPermissions: [],
    showInNavigation: true,
    showOnHome: false,
    eyebrow: "YOUR LEARNING SPACE",
    titleLead: "Choose what you’d like to",
    titleAccent: "work on.",
    description: "Lessons, vocabulary, grammar, and the tools available to your account—all in one place.",
  },
  lessons: {
    view: "lessons",
    label: "Lessons",
    icon: "book",
    requiredPermissions: ["course.view", "lesson.view"],
    showInNavigation: true,
    showOnHome: true,
    homeTitle: "Lessons",
    homeDescription: "Explore courses and structured learning.",
    eyebrow: "LEARNING",
    titleLead: "Your",
    titleAccent: "lessons.",
    description: "Browse courses and continue learning at your own pace.",
    placeholder: {
      title: "Course browsing is next",
      description: "This section is ready in the navigation. The frontend course and lesson browser has not been connected yet.",
    },
  },
  words: {
    view: "words",
    label: "Words",
    icon: "book",
    requiredPermissions: ["vocabulary.view"],
    showInNavigation: true,
    showOnHome: true,
    homeTitle: "Words",
    homeDescription: "Build your own vocabulary collection.",
    eyebrow: "LEARNING",
    titleLead: "Your",
    titleAccent: "vocabulary.",
    description: "Save words, choose a practice session, and track your history.",
  },
  "my-cards": {
    view: "my-cards",
    label: "My cards",
    icon: "book",
    requiredPermissions: ["vocabulary.view"],
    showInNavigation: true,
    showOnHome: true,
    homeTitle: "My cards",
    homeDescription: "Manage private cards and publication requests.",
    eyebrow: "YOUR VOCABULARY",
    titleLead: "Words you",
    titleAccent: "created.",
    description: "Keep your cards private or send one to the team for publication review.",
  },
  schedule: {
    view: "schedule",
    label: "Schedule",
    icon: "calendar",
    requiredPermissions: ["vocabulary.view"],
    showInNavigation: true,
    showOnHome: true,
    homeTitle: "Review schedule",
    homeDescription: "See upcoming words and when they are due.",
    eyebrow: "YOUR REVIEW PLAN",
    titleLead: "See what’s",
    titleAccent: "coming up.",
    description: "Your next words, review intervals, and local due dates in one timeline.",
  },
  grammar: {
    view: "grammar",
    label: "Grammar",
    icon: "grammar",
    requiredPermissions: ["grammar.view"],
    showInNavigation: false,
    showOnHome: false,
    homeTitle: "Grammar",
    homeDescription: "Study grammar topics and examples.",
    eyebrow: "LEARNING",
    titleLead: "Grammar, made",
    titleAccent: "clear.",
    description: "Study grammar topics and examples when you’re ready.",
    placeholder: {
      title: "Grammar content is next",
      description: "This section is ready in the navigation. Grammar content screens have not been connected yet.",
    },
  },
  practice: {
    view: "practice",
    label: "Practice",
    icon: "spark",
    requiredPermissions: ["vocabulary.view"],
    showInNavigation: false,
    showOnHome: false,
    eyebrow: "QUICK PRACTICE",
    titleLead: "A few minutes can",
    titleAccent: "go a long way.",
    description: "Choose a word and bring it back to mind. Every session counts.",
  },
  teacher: {
    view: "teacher",
    label: "Course studio",
    icon: "teacher",
    requiredPermissions: [
      "course.view", "course.create", "course.edit", "course.publish", "course.module.create",
      "course.module.edit", "course.module.delete", "lesson.create", "lesson.edit",
      "lesson.delete", "lesson.publish", "exercise.create", "exercise.edit",
      "exercise.delete", "exercise.publish", "grammar.create", "grammar.edit",
      "grammar.delete", "vocabulary.create", "vocabulary.edit", "vocabulary.publish",
      "mentor.assignments.manage",
    ],
    showInNavigation: true,
    showOnHome: true,
    homeTitle: "Teacher workspace",
    homeDescription: "Create and manage courses and learning content.",
    eyebrow: "TEACHER WORKSPACE",
    titleLead: "Create and manage",
    titleAccent: "learning content.",
    description: "Create course content, publish lessons, and coordinate with your collaborators.",
  },
  admin: {
    view: "admin",
    label: "Admin",
    icon: "admin",
    // vocabulary.view is shared with learners, so it cannot grant access to
    // administration on its own. Card management also requires a write/admin
    // capability; people management requires users.view.
    requiredPermissions: [
      "users.view", "vocabulary.create", "vocabulary.edit",
      "vocabulary.publish", "vocabulary.delete",
    ],
    showInNavigation: true,
    showOnHome: true,
    homeTitle: "Administration",
    homeDescription: "Manage users, access, and platform operations.",
    eyebrow: "ADMINISTRATION",
    titleLead: "Manage the",
    titleAccent: "platform.",
    description: "Manage user accounts, access roles, and shared vocabulary content.",
  },
  settings: {
    view: "settings",
    label: "Account",
    icon: "admin",
    requiredPermissions: [],
    showInNavigation: true,
    showOnHome: false,
    eyebrow: "ACCOUNT SETTINGS",
    titleLead: "Your account,",
    titleAccent: "your controls.",
    description: "Update your password and check which learning features are available to you.",
  },
};

export const platformSectionList = Object.values(platformSections);

export function canManageVocabularyCards(user: User) {
  const permissions = new Set(user.permissions ?? []);
  return permissions.has("vocabulary.view") && [
    "vocabulary.create",
    "vocabulary.edit",
    "vocabulary.publish",
    "vocabulary.delete",
  ].some((permission) => permissions.has(permission));
}

export function canAccessPeopleAdministration(user: User) {
  return user.permissions?.includes("users.view") ?? false;
}

export function isPlatformSectionAvailable(user: User, section: PlatformSection) {
  if (section.view === "home") return true;
  if (section.view === "settings") return true;
  if (section.view === "admin") {
    return canAccessPeopleAdministration(user) || canManageVocabularyCards(user);
  }
  return section.requiredPermissions.some((permission) => user.permissions?.includes(permission));
}

export function getPlatformSection(view: PlatformView) {
  return platformSections[view];
}
