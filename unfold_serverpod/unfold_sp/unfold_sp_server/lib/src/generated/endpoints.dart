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
import 'package:serverpod/serverpod.dart' as _is;
import '../greetings/greeting_endpoint.dart' as _il624ik7;
import '../study/study_endpoint.dart' as _imoa97ic;

class Endpoints extends _is.EndpointDispatch {
  @override
  void initializeEndpoints(_is.Server server) {
    initializeOwnEndpoints(server);
  }

  @override
  void initializeOwnEndpoints(_is.Server server) {
    var endpoints = <String, _is.Endpoint>{
      'greeting': _il624ik7.GreetingEndpoint()
        ..initialize(
          server,
          'greeting',
          null,
        ),
      'study': _imoa97ic.StudyEndpoint()
        ..initialize(
          server,
          'study',
          null,
        ),
    };
    connectors['greeting'] = _is.EndpointConnector(
      name: 'greeting',
      endpoint: endpoints['greeting']!,
      methodConnectors: {
        'hello': _is.MethodConnector(
          name: 'hello',
          params: {
            'name': _is.ParameterDescription(
              name: 'name',
              type: _is.getType<String>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async =>
                  (endpoints['greeting'] as _il624ik7.GreetingEndpoint).hello(
                    session,
                    params['name'],
                  ),
        ),
      },
    );
    connectors['study'] = _is.EndpointConnector(
      name: 'study',
      endpoint: endpoints['study']!,
      methodConnectors: {
        'saveBookmark': _is.MethodConnector(
          name: 'saveBookmark',
          params: {
            'bookId': _is.ParameterDescription(
              name: 'bookId',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'chapter': _is.ParameterDescription(
              name: 'chapter',
              type: _is.getType<int>(),
              nullable: false,
            ),
            'pageId': _is.ParameterDescription(
              name: 'pageId',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'title': _is.ParameterDescription(
              name: 'title',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'subject': _is.ParameterDescription(
              name: 'subject',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'note': _is.ParameterDescription(
              name: 'note',
              type: _is.getType<String?>(),
              nullable: true,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async =>
                  (endpoints['study'] as _imoa97ic.StudyEndpoint).saveBookmark(
                    session,
                    params['bookId'],
                    params['chapter'],
                    params['pageId'],
                    params['title'],
                    params['subject'],
                    note: params['note'],
                  ),
        ),
        'listBookmarks': _is.MethodConnector(
          name: 'listBookmarks',
          params: {
            'limit': _is.ParameterDescription(
              name: 'limit',
              type: _is.getType<int>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async =>
                  (endpoints['study'] as _imoa97ic.StudyEndpoint).listBookmarks(
                    session,
                    limit: params['limit'],
                  ),
        ),
        'deleteBookmark': _is.MethodConnector(
          name: 'deleteBookmark',
          params: {
            'id': _is.ParameterDescription(
              name: 'id',
              type: _is.getType<int>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async => (endpoints['study'] as _imoa97ic.StudyEndpoint)
                  .deleteBookmark(
                    session,
                    params['id'],
                  ),
        ),
        'recordQuizAttempt': _is.MethodConnector(
          name: 'recordQuizAttempt',
          params: {
            'experienceId': _is.ParameterDescription(
              name: 'experienceId',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'title': _is.ParameterDescription(
              name: 'title',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'subject': _is.ParameterDescription(
              name: 'subject',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'score': _is.ParameterDescription(
              name: 'score',
              type: _is.getType<int>(),
              nullable: false,
            ),
            'total': _is.ParameterDescription(
              name: 'total',
              type: _is.getType<int>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async => (endpoints['study'] as _imoa97ic.StudyEndpoint)
                  .recordQuizAttempt(
                    session,
                    params['experienceId'],
                    params['title'],
                    params['subject'],
                    params['score'],
                    params['total'],
                  ),
        ),
        'listQuizAttempts': _is.MethodConnector(
          name: 'listQuizAttempts',
          params: {
            'limit': _is.ParameterDescription(
              name: 'limit',
              type: _is.getType<int>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async => (endpoints['study'] as _imoa97ic.StudyEndpoint)
                  .listQuizAttempts(
                    session,
                    limit: params['limit'],
                  ),
        ),
        'archiveScan': _is.MethodConnector(
          name: 'archiveScan',
          params: {
            'experienceId': _is.ParameterDescription(
              name: 'experienceId',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'title': _is.ParameterDescription(
              name: 'title',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'subject': _is.ParameterDescription(
              name: 'subject',
              type: _is.getType<String>(),
              nullable: false,
            ),
            'base64Data': _is.ParameterDescription(
              name: 'base64Data',
              type: _is.getType<String?>(),
              nullable: true,
            ),
            'mimeType': _is.ParameterDescription(
              name: 'mimeType',
              type: _is.getType<String>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async =>
                  (endpoints['study'] as _imoa97ic.StudyEndpoint).archiveScan(
                    session,
                    params['experienceId'],
                    params['title'],
                    params['subject'],
                    base64Data: params['base64Data'],
                    mimeType: params['mimeType'],
                  ),
        ),
        'listScans': _is.MethodConnector(
          name: 'listScans',
          params: {
            'limit': _is.ParameterDescription(
              name: 'limit',
              type: _is.getType<int>(),
              nullable: false,
            ),
          },
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async =>
                  (endpoints['study'] as _imoa97ic.StudyEndpoint).listScans(
                    session,
                    limit: params['limit'],
                  ),
        ),
        'summary': _is.MethodConnector(
          name: 'summary',
          params: {},
          call:
              (
                _is.Session session,
                Map<String, dynamic> params,
              ) async => (endpoints['study'] as _imoa97ic.StudyEndpoint)
                  .summary(session),
        ),
      },
    );
  }
}
