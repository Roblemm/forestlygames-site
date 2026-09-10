// Generated from Roblox/creator-docs cloud/guides/analytics/metrics.md on 2026-09-10.
// Refresh this catalog when Roblox adds metrics; tool queries validate supported combinations.
export const robloxAnalyticsCatalog = [
  {
    "metric": "ForwardD1Retention",
    "name": "Day 1 retention",
    "category": "Retention",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "ForwardD7Retention",
    "name": "Day 7 retention",
    "category": "Retention",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "ForwardD30Retention",
    "name": "Day 30 retention",
    "category": "Retention",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "DailyCohortRetention",
    "name": "Daily cohort retention",
    "category": "Retention",
    "granularities": [
      "None",
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "CohortDay",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "WeeklyCohortRetention",
    "name": "Weekly cohort retention",
    "category": "Retention",
    "granularities": [
      "None",
      "OneWeek"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "CohortWeek",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "DauMauStickiness",
    "name": "Stickiness (DAU/MAU)",
    "category": "Retention",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "AveragePlayTimeMinutesPerDAU",
    "name": "Average playtime",
    "category": "Engagement",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "IsNewUser",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "AverageSessionLengthMinutes",
    "name": "Average session time",
    "category": "Engagement",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "IsNewUser",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "DailyActiveUsers",
    "name": "Daily active users",
    "category": "Engagement",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Country",
      "Gender",
      "IsNewUser",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "MonthlyActiveUsers",
    "name": "Monthly active users",
    "category": "Engagement",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "IsNewUser",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "TotalPlayTimeHours",
    "name": "Playtime",
    "category": "Engagement",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "IsNewUser",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "TotalSessionsEndedInBucket",
    "name": "New user first session retention",
    "category": "Engagement",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Gender",
      "OperatingSystem",
      "Platform",
      "SessionTimeBucket",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "Visits",
    "name": "Sessions",
    "category": "Engagement",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "IsNewUser",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "AverageRevenuePerPayingUser",
    "name": "Average revenue per paying user (ARPPU)",
    "category": "Monetization",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "AverageRevenuePerUser",
    "name": "Average revenue per DAU (ARPDAU)",
    "category": "Monetization",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "DailyRevenue",
    "name": "Revenue",
    "category": "Monetization",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "BalanceType",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "RevenueSource",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "ItemMonetizationRevenue",
    "name": "Robux Spent (Realtime)",
    "category": "Monetization",
    "granularities": [
      "OneHour",
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "CollectibleItemTargetType",
      "CollectibleItemTargetTypeId",
      "CollectibleItemType",
      "ProductKey",
      "ProductType",
      "SalesLocation"
    ]
  },
  {
    "metric": "PayingUsers",
    "name": "Paying users",
    "category": "Monetization",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "PayingUsersCVR",
    "name": "Payer conversion rate",
    "category": "Monetization",
    "granularities": [
      "OneDay",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Country",
      "Gender",
      "Locale",
      "OperatingSystem",
      "Platform",
      "UserO18Eligibility",
      "UserSegmentationAccountAge",
      "UserSegmentationActivationStatus",
      "UserSegmentationEngagementLevel",
      "UserSegmentationPayerStatus",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "ClickCVR",
    "name": "Users detail page CTR",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "EndToEndCVR",
    "name": "Play rate per unique user",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "ImpressionCVR",
    "name": "Users impression CTR",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "QualifiedEndToEndCVR",
    "name": "Qualified play through rate per user",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "QualifiedUniqueUsersWithPlaySessions",
    "name": "Unique users with qualified plays",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None",
      "OneWeek"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "FunnelSource",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "RFYDeepEngagementRate",
    "name": "Deep play through rate",
    "category": "Acquisition",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Gender"
    ]
  },
  {
    "metric": "RFYPlayThroughRate",
    "name": "Play through rate",
    "category": "Acquisition",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Gender"
    ]
  },
  {
    "metric": "RFYQualifiedPTR",
    "name": "Qualified play through rate (recommendations)",
    "category": "Acquisition",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroupV2",
      "Gender"
    ]
  },
  {
    "metric": "UniqueUsersWithClicks",
    "name": "Users with detail page visits",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "UniqueUsersWithImpressions",
    "name": "Unique users with impressions",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "UniqueUsersWithPlaySessions",
    "name": "Unique users with plays",
    "category": "Acquisition",
    "granularities": [
      "OneDay",
      "None",
      "OneWeek"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AcquisitionSource",
      "AgeGroupV2",
      "FunnelSource",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "Platform",
      "UserSegmentationPlatformActivationStatus",
      "UserSegmentationPlatformSpenderStatus"
    ]
  },
  {
    "metric": "ClientCpuTimeAvg",
    "name": "Client CPU time",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "ClientCpuTimeCategory",
      "ClientCpuTimeSubCategory",
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "ClientCrashCount",
    "name": "Client crash count",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "ClientCrashRate15m",
    "name": "Client crash rate",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "ClientFpsAvg",
    "name": "Client frame rate",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "ClientMemoryUsageAvg",
    "name": "Client memory usage",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "ClientMemoryUsagePercentageAvg",
    "name": "Client memory usage percentage",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "CpuCoreUtilization",
    "name": "CPU core utilization",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "Place"
    ]
  },
  {
    "metric": "OomUnexpectedExits",
    "name": "Unexpected out of memory exits",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "PeakConcurrentPlayers",
    "name": "Peak concurrent players",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "RotraceTotalCalls",
    "name": "Client API calls in first 60s after join",
    "category": "Performance & Stability",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 365,
    "dimensions": [
      "SimplifiedUrl"
    ]
  },
  {
    "metric": "CpuTimeAvg",
    "name": "Server CPU time",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "CpuTimeCategory",
      "CpuTimeSubCategory",
      "Place"
    ]
  },
  {
    "metric": "ServerCrashCount",
    "name": "Server crashes",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "CrashType",
      "Place"
    ]
  },
  {
    "metric": "ServerFrameRateAvg",
    "name": "Server frame rate",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "Place"
    ]
  },
  {
    "metric": "MemoryUsageAvg",
    "name": "Server memory usage by age",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay",
      "None"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryUsageCategory",
      "MemoryUsageSubCategory",
      "Place",
      "ServerAgeBucket"
    ]
  },
  {
    "metric": "MemoryUsageAvg",
    "name": "Server memory usage",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay",
      "None"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryUsageCategory",
      "MemoryUsageSubCategory",
      "Place",
      "ServerAgeBucket"
    ]
  },
  {
    "metric": "SessionDurationSecondsAvg",
    "name": "Session time",
    "category": "Performance & Stability",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryGroup",
      "OperatingSystem",
      "Place",
      "PlaceVersion",
      "Platform"
    ]
  },
  {
    "metric": "EconomyAverageWalletBalance",
    "name": "Average wallet balance",
    "category": "Economy",
    "granularities": [
      "OneDay",
      "OneHour",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CurrencyType",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform",
      "TransactionType"
    ]
  },
  {
    "metric": "EconomyTransactionAmount",
    "name": "Transaction amount",
    "category": "Economy",
    "granularities": [
      "OneDay",
      "OneHour",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CurrencyType",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FlowType",
      "Gender",
      "IsNewUser",
      "ItemSku",
      "OperatingSystem",
      "PayerStatus",
      "Platform",
      "TransactionType"
    ]
  },
  {
    "metric": "EconomyTransactionCount",
    "name": "Transactions",
    "category": "Economy",
    "granularities": [
      "OneDay",
      "OneHour",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CurrencyType",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FlowType",
      "Gender",
      "IsNewUser",
      "ItemSku",
      "OperatingSystem",
      "PayerStatus",
      "Platform",
      "TransactionType"
    ]
  },
  {
    "metric": "FunnelCohortCompletionRate",
    "name": "Cohort completion rate",
    "category": "Funnels",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelCohortSessionCompletionRate",
    "name": "Session cohort completion rate",
    "category": "Funnels",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelCohortStep1Users",
    "name": "FunnelCohortStep1Users",
    "category": "Funnels",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelStepChurnRate",
    "name": "Churn",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelStepCompletionRate",
    "name": "Step completion",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelStepOverallCompletionRate",
    "name": "Total conversion",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelStepTotalCount",
    "name": "Total Sessions",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelUserChurnRate",
    "name": "Churn",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelUserOverallCompletionRate",
    "name": "Total conversion",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelUserStepCompletionRate",
    "name": "Step completion",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "FunnelUserTotalCount",
    "name": "Total users",
    "category": "Funnels",
    "granularities": [
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "FunnelName",
      "FunnelStep",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "CustomEventAvgPerUserValue",
    "name": "Custom events",
    "category": "Custom Events",
    "granularities": [
      "OneDay",
      "OneHour",
      "OneWeek",
      "OneMonth",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AgeGroup",
      "CustomEventName",
      "CustomField1",
      "CustomField2",
      "CustomField3",
      "Gender",
      "IsNewUser",
      "OperatingSystem",
      "PayerStatus",
      "Platform"
    ]
  },
  {
    "metric": "ThumbnailAverageSessionLengthMinutes",
    "name": "ThumbnailAverageSessionLengthMinutes",
    "category": "Thumbnails",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "ThumbnailAsset",
      "ThumbnailList"
    ]
  },
  {
    "metric": "ThumbnailImpressions",
    "name": "Impressions by thumbnail",
    "category": "Thumbnails",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "ThumbnailAsset",
      "ThumbnailList"
    ]
  },
  {
    "metric": "ThumbnailL7QualifiedPTR",
    "name": "7D Qualified Play Through Rate by Thumbnail (Cumulative)",
    "category": "Thumbnails",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "ThumbnailAsset",
      "ThumbnailList"
    ]
  },
  {
    "metric": "ThumbnailQualifiedPTR",
    "name": "Qualified play through rate by thumbnail",
    "category": "Thumbnails",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "ThumbnailAsset",
      "ThumbnailList"
    ]
  },
  {
    "metric": "ThumbnailQualifiedPlays",
    "name": "ThumbnailQualifiedPlays",
    "category": "Thumbnails",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "ThumbnailAsset",
      "ThumbnailList"
    ]
  },
  {
    "metric": "ThumbnailWinningSegments",
    "name": "ThumbnailWinningSegments",
    "category": "Thumbnails",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "ThumbnailAsset",
      "ThumbnailList"
    ]
  },
  {
    "metric": "SpeechToTextTranscriptionStatuses",
    "name": "Audio transcription API responses by status",
    "category": "Speech-to-Text",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "SpeechToTextTranscriptionStatus"
    ]
  },
  {
    "metric": "SpeechToTextTranscriptionUsage",
    "name": "Audio transcription API usage",
    "category": "Speech-to-Text",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "SpeechToTextTranscriptionStatus"
    ]
  },
  {
    "metric": "TextToSpeechAssetSuccesses",
    "name": "Audio generation API asset generation successes",
    "category": "Text-to-Speech",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": []
  },
  {
    "metric": "TextToSpeechRawAudioErrors",
    "name": "Audio generation API responses by status",
    "category": "Text-to-Speech",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "TextToSpeechRawAudioStatus"
    ]
  },
  {
    "metric": "TextToSpeechRawAudioSuccesses",
    "name": "Audio generation API usage",
    "category": "Text-to-Speech",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "TextToSpeechRawAudioStatus"
    ]
  },
  {
    "metric": "MatchmakingCategoricalCustomSignalsSimilarityRatioAvg",
    "name": "Categorical custom signal similarity ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay",
      "None"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Locale",
      "MatchmakingCategoricalCustomSignal",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingNumericCustomSignalsDifferenceAvg",
    "name": "Numerical custom signal difference",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay",
      "None"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Locale",
      "MatchmakingNumericCustomSignal",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsAgeDifferenceAvg",
    "name": "Age difference",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsCommonChatGroupRatioAvg",
    "name": "Common text chat ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsCommonDeviceTypeRatioAvg",
    "name": "Common device ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsCommonLanguageRatioAvg",
    "name": "Common language ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsEstimatePingAvg",
    "name": "Estimated ping",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsOccupancyRatioAvg",
    "name": "Occupancy ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsPlayHistoryDifferenceAvg",
    "name": "Play history difference",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsPreferredPlayerMatchRatioAvg",
    "name": "Average friends match ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "MatchmakingSignalsVoiceChatRatioAvg",
    "name": "Voice chat ratio",
    "category": "Matchmaking",
    "granularities": [
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 90,
    "dimensions": [
      "AgeGroup",
      "Country",
      "Locale",
      "Place",
      "Platform"
    ]
  },
  {
    "metric": "DataStoreConsumedListRequests",
    "name": "List request quota consumption",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreRequestSource",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreConsumedReadRequests",
    "name": "Read request quota consumption",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreRequestSource",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreConsumedRemoveRequests",
    "name": "Remove request quota consumption",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreRequestSource",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreConsumedWriteRequests",
    "name": "Write request quota consumption",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreRequestSource",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreListRequests",
    "name": "List quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreListRequestsByEndpoint",
    "name": "List quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreOperation",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreReadRequests",
    "name": "Read quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreReadRequestsByEndpoint",
    "name": "Read quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreOperation",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreRemoveRequests",
    "name": "Remove quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreRemoveRequestsByEndpoint",
    "name": "Remove quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreOperation",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreRequests",
    "name": "Request count by API and status",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreOperation",
      "DataStoreStatus",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreRequestsByEndpoint",
    "name": "Request count by API",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreOperation",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreRequestsByStatus",
    "name": "Request count by status",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreStatus",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreStorageUsageBytes",
    "name": "Storage usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": []
  },
  {
    "metric": "DataStoreWriteRequests",
    "name": "Write quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "DataStoreWriteRequestsByEndpoint",
    "name": "Write quota usage",
    "category": "Data Store",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "DataStoreOperation",
      "DataStoreTypeV2"
    ]
  },
  {
    "metric": "MemoryStoreMemoryUsageBytes",
    "name": "Memory usage",
    "category": "Memory Stores",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": []
  },
  {
    "metric": "MemoryStoreRequestUnitsByEndpoint",
    "name": "API request units",
    "category": "Memory Stores",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryStoreOperation"
    ]
  },
  {
    "metric": "MemoryStoreRequests",
    "name": "Request count by API and status",
    "category": "Memory Stores",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryStoreOperation",
      "MemoryStoreStatus"
    ]
  },
  {
    "metric": "MemoryStoreRequestsByEndpoint",
    "name": "Request count by API",
    "category": "Memory Stores",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryStoreOperation"
    ]
  },
  {
    "metric": "MemoryStoreRequestsByStatus",
    "name": "Request count by status",
    "category": "Memory Stores",
    "granularities": [
      "OneMinute",
      "HalfHour",
      "OneHour",
      "OneDay"
    ],
    "retentionDays": 28,
    "dimensions": [
      "MemoryStoreStatus"
    ]
  },
  {
    "metric": "TotalAbuseReports",
    "name": "Total abuse reports",
    "category": "Safety",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AbuseCategory",
      "AbuseChannel"
    ]
  },
  {
    "metric": "UniqueAbuseReportSubmittersPer1000PlaytimeHours",
    "name": "Abuse report submitters per 1000 playtime hours",
    "category": "Safety",
    "granularities": [
      "OneDay"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AbuseCategory",
      "AbuseChannel"
    ]
  },
  {
    "metric": "AdsPublisherReportingTotalImpressions",
    "name": "Impressions",
    "category": "Advertising",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AdFormat",
      "AdInstanceName",
      "AdPlacementId",
      "AdsPublisherReportingDataVersion",
      "Country",
      "Gender",
      "OperatingSystem",
      "Platform"
    ]
  },
  {
    "metric": "AdsPublisherReportingTotalRevenueRobux",
    "name": "Total revenue",
    "category": "Advertising",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AdFormat",
      "AdInstanceName",
      "AdPlacementId",
      "AdsPublisherReportingDataVersion",
      "Country",
      "Gender",
      "OperatingSystem",
      "Platform"
    ]
  },
  {
    "metric": "AdsPublisherReportingVideo2DDailyUniqueViewer",
    "name": "Rewarded video daily unique viewers",
    "category": "Advertising",
    "granularities": [
      "OneDay",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AdFormat",
      "AdInstanceName",
      "AdPlacementId",
      "AdsPublisherReportingDataVersion",
      "Country",
      "Gender",
      "OperatingSystem",
      "Platform"
    ]
  },
  {
    "metric": "AdsPublisherReportingVideo2DEpmNoUnvalidatedPc",
    "name": "Rewarded video earnings per mille (EPM)",
    "category": "Advertising",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AdFormat",
      "AdInstanceName",
      "AdPlacementId",
      "AdsPublisherReportingDataVersion",
      "Country",
      "Gender",
      "OperatingSystem",
      "Platform"
    ]
  },
  {
    "metric": "AdsPublisherReportingVideo2DImpressions",
    "name": "Rewarded video impressions",
    "category": "Advertising",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AdFormat",
      "AdInstanceName",
      "AdPlacementId",
      "AdsPublisherReportingDataVersion",
      "Country",
      "Gender",
      "OperatingSystem",
      "Platform"
    ]
  },
  {
    "metric": "AdsPublisherReportingVideo2DRevenueRobux",
    "name": "Rewarded video earnings",
    "category": "Advertising",
    "granularities": [
      "OneDay",
      "OneHour",
      "None"
    ],
    "retentionDays": 1468,
    "dimensions": [
      "AdFormat",
      "AdInstanceName",
      "AdPlacementId",
      "AdsPublisherReportingDataVersion",
      "Country",
      "Gender",
      "OperatingSystem",
      "Platform"
    ]
  }
] as const;
