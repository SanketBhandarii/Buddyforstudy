/* AUTOMATICALLY GENERATED CODE DO NOT MODIFY */
/*   To generate run: "serverpod generate"    */

// ignore_for_file: implementation_imports
// ignore_for_file: library_private_types_in_public_api
// ignore_for_file: non_constant_identifier_names
// ignore_for_file: public_member_api_docs
// ignore_for_file: type_literal_in_constant_pattern
// ignore_for_file: use_super_parameters
// ignore_for_file: invalid_use_of_internal_member

// ignore_for_file: no_leading_underscores_for_library_prefixes
import 'dart:async' as _ida;
import 'package:http/http.dart' as _i85jenna;
import 'package:serverpod_client/serverpod_client.dart' as _isc;
import 'package:unfold_sp_client/src/protocol/greetings/greeting.dart'
    as _iz3r9zyk;
import 'package:unfold_sp_client/src/protocol/study/quiz_attempt.dart'
    as _ijrqirr2;
import 'package:unfold_sp_client/src/protocol/study/saved_scan.dart'
    as _i09yd285;
import 'package:unfold_sp_client/src/protocol/study/study_bookmark.dart'
    as _irni8sx1;
import 'package:unfold_sp_client/src/protocol/study/study_summary.dart'
    as _ic8qsdbm;
import 'protocol.dart' as _il2as5qe;

/// This is an example endpoint that returns a greeting message through
/// its [hello] method.
/// {@category Endpoint}
class EndpointGreeting extends _isc.EndpointRef {
  EndpointGreeting(_isc.EndpointCaller caller) : super(caller);

  @override
  String get name => 'greeting';

  /// Returns a personalized greeting message: "Hello {name}".
  _ida.Future<_iz3r9zyk.Greeting> hello(String name) =>
      caller.callServerEndpoint<_iz3r9zyk.Greeting>(
        'greeting',
        'hello',
        {'name': name},
      );
}

/// Core Serverpod RPC endpoint managing Unfold study persistence,
/// PostgreSQL state, and Serverpod Cloud Storage snapshots.
/// {@category Endpoint}
class EndpointStudy extends _isc.EndpointRef {
  EndpointStudy(_isc.EndpointCaller caller) : super(caller);

  @override
  String get name => 'study';

  _ida.Future<_irni8sx1.StudyBookmark> saveBookmark(
    String bookId,
    int chapter,
    String pageId,
    String title,
    String subject, {
    String? note,
  }) => caller.callServerEndpoint<_irni8sx1.StudyBookmark>(
    'study',
    'saveBookmark',
    {
      'bookId': bookId,
      'chapter': chapter,
      'pageId': pageId,
      'title': title,
      'subject': subject,
      'note': note,
    },
  );

  _ida.Future<List<_irni8sx1.StudyBookmark>> listBookmarks({
    required int limit,
  }) => caller.callServerEndpoint<List<_irni8sx1.StudyBookmark>>(
    'study',
    'listBookmarks',
    {'limit': limit},
  );

  _ida.Future<bool> deleteBookmark(int id) => caller.callServerEndpoint<bool>(
    'study',
    'deleteBookmark',
    {'id': id},
  );

  _ida.Future<_ijrqirr2.QuizAttempt> recordQuizAttempt(
    String experienceId,
    String title,
    String subject,
    int score,
    int total,
  ) => caller.callServerEndpoint<_ijrqirr2.QuizAttempt>(
    'study',
    'recordQuizAttempt',
    {
      'experienceId': experienceId,
      'title': title,
      'subject': subject,
      'score': score,
      'total': total,
    },
  );

  _ida.Future<List<_ijrqirr2.QuizAttempt>> listQuizAttempts({
    required int limit,
  }) => caller.callServerEndpoint<List<_ijrqirr2.QuizAttempt>>(
    'study',
    'listQuizAttempts',
    {'limit': limit},
  );

  _ida.Future<_i09yd285.SavedScan> archiveScan(
    String experienceId,
    String title,
    String subject, {
    String? base64Data,
    required String mimeType,
  }) => caller.callServerEndpoint<_i09yd285.SavedScan>(
    'study',
    'archiveScan',
    {
      'experienceId': experienceId,
      'title': title,
      'subject': subject,
      'base64Data': base64Data,
      'mimeType': mimeType,
    },
  );

  _ida.Future<List<_i09yd285.SavedScan>> listScans({required int limit}) =>
      caller.callServerEndpoint<List<_i09yd285.SavedScan>>(
        'study',
        'listScans',
        {'limit': limit},
      );

  _ida.Future<_ic8qsdbm.StudySummary> summary() =>
      caller.callServerEndpoint<_ic8qsdbm.StudySummary>(
        'study',
        'summary',
        {},
      );
}

class Client extends _isc.ServerpodClientShared {
  Client(
    String host, {
    dynamic securityContext,
    Duration? streamingConnectionTimeout,
    Duration? connectionTimeout,
    Function(
      _isc.MethodCallContext,
      Object,
      StackTrace,
    )?
    onFailedCall,
    Function(_isc.MethodCallContext)? onSucceededCall,
    bool? disconnectStreamsOnLostInternetConnection,
    _i85jenna.Client? httpClientOverride,
  }) : super(
         host,
         _il2as5qe.Protocol(),
         securityContext: securityContext,
         streamingConnectionTimeout: streamingConnectionTimeout,
         connectionTimeout: connectionTimeout,
         onFailedCall: onFailedCall,
         onSucceededCall: onSucceededCall,
         disconnectStreamsOnLostInternetConnection:
             disconnectStreamsOnLostInternetConnection,
         httpClientOverride: httpClientOverride,
       );

  late final EndpointGreeting greeting = EndpointGreeting(this);

  late final EndpointStudy study = EndpointStudy(this);

  @override
  Map<String, _isc.EndpointRef> get endpointRefLookup => {
    'greeting': greeting,
    'study': study,
  };

  @override
  Map<String, _isc.ModuleEndpointCaller> get moduleLookup => {};
}
