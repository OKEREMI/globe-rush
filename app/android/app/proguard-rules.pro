# Keep rules for the release build (R8 shrinks and renames code).
#
# Room creates each database by reflection: Class.forName("<Name>_Impl")
# .newInstance(). Old Room versions (2.2.x, pulled in by WorkManager through
# the Google Mobile Ads SDK) ship no keep rule for that constructor, so R8
# removed it and the release app crashed at launch with "Failed to create an
# instance of androidx.work.impl.WorkDatabase" (12 Nov 2026).
-keep class * extends androidx.room.RoomDatabase { <init>(); }
