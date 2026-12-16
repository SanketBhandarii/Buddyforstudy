import 'dart:io';

import 'package:serverpod_cloud_storage/serverpod_cloud_storage.dart';

import 'src/generated/serverpod.dart';
import 'src/web/routes/study_api_route.dart';

/// The starting point of the Serverpod server for Unfold on Serverpod Cloud.
void run(List<String> args) async {
  final pod = Serverpod(args);

  // Serverpod PostgreSQL + Storage Buckets JSON routes for Unfold web client.
  pod.webServer.addRoute(StudyHealthRoute(), '/api/sp/health');
  pod.webServer.addRoute(StudyBookmarksRoute(), '/api/sp/bookmarks');
  pod.webServer.addRoute(StudyQuizzesRoute(), '/api/sp/quizzes');
  pod.webServer.addRoute(StudyScansRoute(), '/api/sp/scans');

  // Serve the compiled Unfold React/Three.js Single-Page Application cleanly at '/'.
  pod.webServer.addRoute(
    SpaRoute(
      Directory('web/app'),
      fallback: File('web/app/index.html'),
    ),
  );

  // Managed Serverpod Cloud Storage buckets (with PostgreSQL fallback locally).
  pod.addCloudStorage(
    await ServerpodCloudProvider.private(
      fallback: () => DatabaseCloudStorage('private'),
    ),
  );
  pod.addCloudStorage(
    await ServerpodCloudProvider.public(
      fallback: () => DatabaseCloudStorage('public'),
    ),
  );

  await pod.start();
}
