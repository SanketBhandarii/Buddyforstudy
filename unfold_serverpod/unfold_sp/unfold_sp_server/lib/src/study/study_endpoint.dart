import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:serverpod/serverpod.dart';

import '../generated/protocol.dart';

String computeOriginFromEnv() =>
    Platform.environment['UNFOLD_COMPUTE_ORIGIN'] ??
    'https://unfold-52520628828.asia-south1.run.app';

/// Core Serverpod RPC endpoint managing Unfold study persistence,
/// PostgreSQL state, and Serverpod Cloud Storage snapshots.
class StudyEndpoint extends Endpoint {
  Future<StudyBookmark> saveBookmark(
    Session session,
    String bookId,
    int chapter,
    String pageId,
    String title,
    String subject, {
    String? note,
  }) async {
    final row = StudyBookmark(
      bookId: bookId,
      chapter: chapter,
      pageId: pageId,
      title: title,
      subject: subject,
      note: note,
      createdAt: DateTime.now().toUtc(),
    );
    return StudyBookmark.db.insertRow(session, row);
  }

  Future<List<StudyBookmark>> listBookmarks(
    Session session, {
    int limit = 50,
  }) async {
    return StudyBookmark.db.find(
      session,
      orderBy: (t) => t.createdAt.desc(),
      limit: limit.clamp(1, 200),
    );
  }

  Future<bool> deleteBookmark(Session session, int id) async {
    final deleted = await StudyBookmark.db.deleteWhere(
      session,
      where: (t) => t.id.equals(id),
    );
    return deleted.isNotEmpty;
  }

  Future<QuizAttempt> recordQuizAttempt(
    Session session,
    String experienceId,
    String title,
    String subject,
    int score,
    int total,
  ) async {
    final row = QuizAttempt(
      experienceId: experienceId,
      title: title,
      subject: subject,
      score: score,
      total: total,
      createdAt: DateTime.now().toUtc(),
    );
    return QuizAttempt.db.insertRow(session, row);
  }

  Future<List<QuizAttempt>> listQuizAttempts(
    Session session, {
    int limit = 50,
  }) async {
    return QuizAttempt.db.find(
      session,
      orderBy: (t) => t.createdAt.desc(),
      limit: limit.clamp(1, 200),
    );
  }

  Future<SavedScan> archiveScan(
    Session session,
    String experienceId,
    String title,
    String subject, {
    String? base64Data,
    String mimeType = 'image/jpeg',
  }) async {
    final safeId = experienceId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '');
    final ext = mimeType.contains('png') ? 'png' : 'jpg';
    final storagePath = 'scans/$safeId-${DateTime.now().millisecondsSinceEpoch}.$ext';

    if (base64Data != null && base64Data.isNotEmpty) {
      final bytes = base64Decode(base64Data);
      await session.storage.storeFile(
        storageId: 'public',
        path: storagePath,
        byteData: ByteData.sublistView(Uint8List.fromList(bytes)),
      );
    }

    final row = SavedScan(
      experienceId: experienceId,
      title: title,
      subject: subject,
      storagePath: storagePath,
      mimeType: mimeType,
      createdAt: DateTime.now().toUtc(),
    );
    return SavedScan.db.insertRow(session, row);
  }

  Future<List<SavedScan>> listScans(
    Session session, {
    int limit = 30,
  }) async {
    return SavedScan.db.find(
      session,
      orderBy: (t) => t.createdAt.desc(),
      limit: limit.clamp(1, 100),
    );
  }

  Future<StudySummary> summary(Session session) async {
    final bookmarks = await StudyBookmark.db.count(session);
    final quizzes = await QuizAttempt.db.count(session);
    final scans = await SavedScan.db.count(session);
    return StudySummary(
      bookmarkCount: bookmarks,
      quizCount: quizzes,
      scanCount: scans,
      computeBackendUrl: computeOriginFromEnv(),
      serverpodStatus: 'healthy',
    );
  }
}
