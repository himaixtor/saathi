import { createContext, useContext, useEffect } from 'react';

const LanguageContext = createContext();

// SAATHI portal is English-only. The provider keeps the same API so pages don't change.
export const LanguageProvider = ({ children }) => {
  const language = 'en';

  useEffect(() => {
    localStorage.removeItem('language');
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.body.className = 'ltr';
  }, []);

  const toggleLanguage = () => {};

  return (
    <LanguageContext.Provider value={{ language, toggleLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return context;
};

// Comprehensive Translations Dictionary
export const translations = {
  en: {
    // Navigation
    chat: 'Chat',
    dashboard: 'Dashboard',
    chatHistory: 'Chat History',
    knowledgeBase: 'Knowledge Base',
    tokenUsage: 'Token Usage & Billing',
    scheduler: 'Scheduler',
    userManagement: 'Users',
    licenseManagement: 'License Management',
    logout: 'Logout',

    // Dashboard
    enterpriseInsights: 'Enterprise insights',
    totalConversations: 'Total conversations',
    ledsCaptured: 'Leads captured',
    ingestedDocuments: 'Ingested documents',
    ingestedURLs: 'Ingested URLs',
    activeChats24h: 'Active chats (24h)',
    tokenUsageCost: 'Token Usage Cost (Daily)',
    languageBreakdown: 'Language breakdown (chats)',
    dailyActivityChart: 'Daily Activity Chart',
    hourlyActivityChart: 'Hourly Activity Chart',

    // Chat
    sendMessage: 'Send message',
    typeMessage: 'Type your message...',
    chatMessages: 'Chat Messages',
    noChatsAvailable: 'No chats available',
    loading: 'Loading...',

    // User Management
    users: 'Users',
    name: 'Name',
    email: 'Email',
    role: 'Role',
    status: 'Status',
    actions: 'Actions',
    edit: 'Edit',
    delete: 'Delete',
    add: 'Add',
    addUser: 'Add User',
    editUser: 'Edit User',
    deleteUser: 'Delete User',
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',

    // Knowledge Base
    documents: 'Documents',
    urls: 'URLs',
    uploadDocument: 'Upload Document',
    addURL: 'Add URL',
    file: 'File',
    document: 'Document',
    url: 'URL',
    upload: 'Upload',

    // Scheduler
    jobs: 'Jobs',
    createJob: 'Create Job',
    jobName: 'Job Name',
    schedule: 'Schedule',
    frequency: 'Frequency',
    enabled: 'Enabled',
    disabled: 'Disabled',

    // Knowledge Base (TrainAI)
    aiTraining: 'AI Training',
    trainChatbot: 'Train Chatbot',
    ingestedUrls: 'Ingested URLs',
    uploadDocumentsToTrain: 'Upload Documents to Train',
    trainedDocuments: 'Trained Documents',
    trainChatbotWithUrls: 'Train Chatbot with URLs',
    clickToUploadFiles: 'Click to upload files (max 50MB each)',
    supportedFormats: 'Supported: PDF, Images, CSV, Excel, Text, HTML, Word | Select multiple files',
    uploading: 'Uploading...',
    uploadingProgress: 'Upload in progress. Please don\'t close this tab or refresh the page.',
    trainingInProgress: 'Training in Progress',
    pleaseWaitTraining: 'Please wait while your files are being trained.',
    doNotCloseWarning: '⚠️ Do not close, refresh, or navigate away from this page.',
    filesToUpload: 'Files to Upload',
    done: 'Done',
    failed: 'Failed',
    pending: 'Pending',
    uploadFiles: 'Upload Files',
    confirmAndTrain: 'Confirm and Train',
    noDocuments: 'No documents uploaded yet.',
    addDocument: 'Add Document',
    clearAndRefresh: 'Clear and refresh upload section',
    searchDocuments: 'Search documents...',
    filename: 'Filename',
    ingested: 'Ingested',
    view: 'View',
    revert: 'Revert',
    pageName: 'Page Name',
    addUrl: 'Add URL',
    removeUrl: 'Remove URL',
    trainingUrl: 'Training URL',
    urlResult: 'URL Result',
    noUrls: 'No URLs trained yet.',
    trainUrls: 'Train URLs',
    processUrlsError: 'Failed to process URLs',
    exceeds50mb: 'exceeds 50MB limit',
    loadingDocuments: 'Loading documents...',

    // Chat History (Chats)
    conversationIntelligence: 'Conversation intelligence',
    chatHistoryTitle: 'Chat History',
    allConversations: 'All Conversations',
    deletedChats: 'Deleted Chats',
    export: 'Export',
    searchPlaceholder: 'Search by user name, email, or conversation content...',
    searchNameEmail: 'Search name, email, session...',
    conversation: 'Conversation',
    userColumn: 'User',
    messagesColumn: 'Messages',
    lastActivity: 'Last Activity',
    statusColumn: 'Status',
    actionsColumn: 'Actions',
    sessionId: 'Session ID',
    nameColumn: 'Name',
    emailColumn: 'Email',
    languageColumn: 'Language',
    interestedIn: 'Interested In',
    leadColumn: 'Lead',
    reviewsColumn: 'Reviews',
    createdColumn: 'Created',
    noOtherConversations: "No other users' conversations yet",
    noDeletedChats: 'No deleted chats',
    deleted: 'Deleted',
    active: 'Active',
    copyFullId: 'Copy full ID',
    download: 'Download',
    downloadCsv: 'Download CSV',
    hideEmail: 'Hide email',
    showEmail: 'Show email',
    deleteSession: 'Delete this session?',
    accessRestricted: 'Access Restricted',
    chatHistoryAdminOnly: 'Chat History is only available to Admin and Super Admin users.',
    yes: 'Yes',
    noAnswer: 'No',

    // Token Usage
    usage: 'Usage',
    totalTokens: 'Total Tokens',
    cost: 'Cost',
    period: 'Period',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',

    // License Management
    license: 'License',
    licenseKey: 'License Key',
    expiryDate: 'Expiry Date',
    activate: 'Activate',
    deactivate: 'Deactivate',
    inactive: 'Inactive',
    expired: 'Expired',

    // Chat History
    date: 'Date',
    user: 'User',
    messages: 'Messages',
    noConversations: 'No conversations found',

    // Login
    projectSaathi: 'GUJARAT POLICE',
    saathiTagline: 'Smart AI Assistant for Task Handling & Information',
    secureConsole: 'Secure Admin Console',
    secureEnvironment: 'Inside Gujarat Police secure environment. No data leaves.',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    signIn: 'Sign in',
    signingIn: 'Signing in…',
    secureSignIn: 'Secure Sign-In',
    systemOnline: 'System Online',
    hidePassword: 'Hide password',
    showPassword: 'Show password',
    invalidCredentials: 'Invalid credentials',

    // Common
    search: 'Search...',
    filter: 'Filter',
    sort: 'Sort',
    error: 'Error',
    success: 'Success',
    warning: 'Warning',
    info: 'Information',
    confirmDelete: 'Are you sure you want to delete this?',
    no: 'No',
    back: 'Back',
    next: 'Next',
    previous: 'Previous',
    page: 'Page',
    of: 'of',
  }
};

export const t = (key, language = 'en') => {
  return translations[language]?.[key] || translations['en'][key] || key;
};

// Hook for easy translation usage
export const useTranslate = () => {
  const { language } = useLanguage();
  return (key) => t(key, language);
};
