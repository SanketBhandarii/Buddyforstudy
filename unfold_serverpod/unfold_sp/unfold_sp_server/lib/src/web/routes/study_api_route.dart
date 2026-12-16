import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:serverpod/serverpod.dart';

import '../../generated/protocol.dart';
import '../../study/study_endpoint.dart';

Response _jsonOk(Object data) => Response.ok(
      body: Body.fromString(jsonEncode(data), mimeType: MimeType.json),
    );

Response _jsonBadRequest(String message) => Response.badRequest(
      body: Body.fromString(
        jsonEncode({'error': message}),
        mimeType: MimeType.json,
      ),
    );

Future<Map<String, dynamic>?> _readJsonBody(Request request) async {
  final builder = BytesBuilder(copy: false);
  var total = 0;
  await for (final chunk in request.read()) {
    total += chunk.length;
    if (total > 2 * 1024 * 1024) return null;
    builder.add(chunk);
  }
  final text = utf8.decode(builder.takeBytes()).trim();
  if (text.isEmpty) return <String, dynamic>{};
  final decoded = jsonDecode(text);
  return decoded is Map<String, dynamic> ? decoded : null;
}

/// REST health endpoint verifying Serverpod + PostgreSQL connectivity.
class StudyHealthRoute extends Route {
  StudyHealthRoute() : super(methods: {Method.get});

  @override
  FutureOr<Result> handleCall(Session session, Request request) async {
    final bookmarks = await StudyBookmark.db.count(session);
    final quizzes = await QuizAttempt.db.count(session);
    final scans = await SavedScan.db.count(session);
    return _jsonOk({
      'ok': true,
      'service': 'unfold-serverpod',
      'database': 'postgresql',
      'counts': {
        'bookmarks': bookmarks,
        'quizzes': quizzes,
        'scans': scans,
      },
      'computeBackend': computeOriginFromEnv(),
      'timestamp': DateTime.now().toUtc().toIso8601String(),
    });
  }
}

/// REST endpoint for reading & persisting textbook bookmarks in PostgreSQL.
class StudyBookmarksRoute extends Route {
  StudyBookmarksRoute() : super(methods: {Method.get, Method.post});

  @override
  FutureOr<Result> handleCall(Session session, Request request) async {
    if (request.method == Method.get) {
      final rows = await StudyBookmark.db.find(
        session,
        orderBy: (t) => t.createdAt.desc(),
        limit: 50,
      );
      return _jsonOk({'bookmarks': rows.map((r) => r.toJson()).toList()});
    }

    final body = await _readJsonBody(request);
    if (body == null) return _jsonBadRequest('Invalid JSON body.');
    final bookId = body['bookId']?.toString() ?? '';
    final pageId = body['pageId']?.toString() ?? '';
    if (bookId.isEmpty || pageId.isEmpty) {
      return _jsonBadRequest('bookId and pageId are required.');
    }
    final inserted = await StudyBookmark.db.insertRow(
      session,
      StudyBookmark(
        bookId: bookId,
        chapter: (body['chapter'] as num?)?.toInt() ?? 1,
        pageId: pageId,
        title: body['title']?.toString() ?? pageId,
        subject: body['subject']?.toString() ?? 'Engineering',
        note: body['note']?.toString(),
        createdAt: DateTime.now().toUtc(),
      ),
    );
    return _jsonOk({'bookmark': inserted.toJson()});
  }
}

/// REST endpoint for reading & persisting quiz attempts in PostgreSQL.
class StudyQuizzesRoute extends Route {
  StudyQuizzesRoute() : super(methods: {Method.get, Method.post});

  @override
  FutureOr<Result> handleCall(Session session, Request request) async {
    if (request.method == Method.get) {
      final rows = await QuizAttempt.db.find(
        session,
        orderBy: (t) => t.createdAt.desc(),
        limit: 50,
      );
      return _jsonOk({'attempts': rows.map((r) => r.toJson()).toList()});
    }

    final body = await _readJsonBody(request);
    if (body == null) return _jsonBadRequest('Invalid JSON body.');
    final experienceId = body['experienceId']?.toString() ?? '';
    if (experienceId.isEmpty) {
      return _jsonBadRequest('experienceId is required.');
    }
    final inserted = await QuizAttempt.db.insertRow(
      session,
      QuizAttempt(
        experienceId: experienceId,
        title: body['title']?.toString() ?? 'Unfold Quiz',
        subject: body['subject']?.toString() ?? 'Engineering',
        score: (body['score'] as num?)?.toInt() ?? 0,
        total: (body['total'] as num?)?.toInt() ?? 1,
        createdAt: DateTime.now().toUtc(),
      ),
    );
    return _jsonOk({'attempt': inserted.toJson()});
  }
}

/// REST endpoint for reading & archiving page scan snapshots using Serverpod Storage Buckets.
class StudyScansRoute extends Route {
  StudyScansRoute() : super(methods: {Method.get, Method.post});

  @override
  FutureOr<Result> handleCall(Session session, Request request) async {
    if (request.method == Method.get) {
      final rows = await SavedScan.db.find(
        session,
        orderBy: (t) => t.createdAt.desc(),
        limit: 30,
      );
      return _jsonOk({'scans': rows.map((r) => r.toJson()).toList()});
    }

    final body = await _readJsonBody(request);
    if (body == null) return _jsonBadRequest('Invalid JSON body.');
    final experienceId = body['experienceId']?.toString() ?? '';
    if (experienceId.isEmpty) {
      return _jsonBadRequest('experienceId is required.');
    }
    final safeId = experienceId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '');
    final mimeType = body['mimeType']?.toString() ?? 'image/jpeg';
    final ext = mimeType.contains('png') ? 'png' : 'jpg';
    final storagePath =
        'scans/$safeId-${DateTime.now().millisecondsSinceEpoch}.$ext';

    final base64Data = body['base64Data']?.toString();
    if (base64Data != null && base64Data.isNotEmpty) {
      final bytes = base64Decode(base64Data);
      await session.storage.storeFile(
        storageId: 'public',
        path: storagePath,
        byteData: ByteData.sublistView(Uint8List.fromList(bytes)),
      );
    }

    final inserted = await SavedScan.db.insertRow(
      session,
      SavedScan(
        experienceId: experienceId,
        title: body['title']?.toString() ?? 'Scanned Page',
        subject: body['subject']?.toString() ?? 'Engineering',
        storagePath: storagePath,
        mimeType: mimeType,
        createdAt: DateTime.now().toUtc(),
      ),
    );
    return _jsonOk({'scan': inserted.toJson()});
  }
}
