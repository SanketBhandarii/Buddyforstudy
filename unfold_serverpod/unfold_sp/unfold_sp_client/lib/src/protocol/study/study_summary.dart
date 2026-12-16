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
import 'package:serverpod_client/serverpod_client.dart' as _isc;

abstract class StudySummary
    implements _isc.SerializableModel, _isc.ProtocolSerialization {
  StudySummary._({
    required this.bookmarkCount,
    required this.quizCount,
    required this.scanCount,
    required this.computeBackendUrl,
    required this.serverpodStatus,
  });

  factory StudySummary({
    required int bookmarkCount,
    required int quizCount,
    required int scanCount,
    required String computeBackendUrl,
    required String serverpodStatus,
  }) = _StudySummaryImpl;

  factory StudySummary.fromJson(Map<String, dynamic> jsonSerialization) {
    return StudySummary(
      bookmarkCount: jsonSerialization['bookmarkCount'] as int,
      quizCount: jsonSerialization['quizCount'] as int,
      scanCount: jsonSerialization['scanCount'] as int,
      computeBackendUrl: jsonSerialization['computeBackendUrl'] as String,
      serverpodStatus: jsonSerialization['serverpodStatus'] as String,
    );
  }

  int bookmarkCount;

  int quizCount;

  int scanCount;

  String computeBackendUrl;

  String serverpodStatus;

  /// Returns a shallow copy of this [StudySummary]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
  StudySummary copyWith({
    int? bookmarkCount,
    int? quizCount,
    int? scanCount,
    String? computeBackendUrl,
    String? serverpodStatus,
  });
  @override
  Map<String, dynamic> toJson() {
    return {
      '__className__': 'StudySummary',
      'bookmarkCount': bookmarkCount,
      'quizCount': quizCount,
      'scanCount': scanCount,
      'computeBackendUrl': computeBackendUrl,
      'serverpodStatus': serverpodStatus,
    };
  }

  @override
  Map<String, dynamic> toJsonForProtocol() {
    return {
      '__className__': 'StudySummary',
      'bookmarkCount': bookmarkCount,
      'quizCount': quizCount,
      'scanCount': scanCount,
      'computeBackendUrl': computeBackendUrl,
      'serverpodStatus': serverpodStatus,
    };
  }

  @override
  String toString() {
    return _isc.SerializationManager.encode(this);
  }
}

class _StudySummaryImpl extends StudySummary {
  _StudySummaryImpl({
    required int bookmarkCount,
    required int quizCount,
    required int scanCount,
    required String computeBackendUrl,
    required String serverpodStatus,
  }) : super._(
         bookmarkCount: bookmarkCount,
         quizCount: quizCount,
         scanCount: scanCount,
         computeBackendUrl: computeBackendUrl,
         serverpodStatus: serverpodStatus,
       );

  /// Returns a shallow copy of this [StudySummary]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
  @override
  StudySummary copyWith({
    int? bookmarkCount,
    int? quizCount,
    int? scanCount,
    String? computeBackendUrl,
    String? serverpodStatus,
  }) {
    return StudySummary(
      bookmarkCount: bookmarkCount ?? this.bookmarkCount,
      quizCount: quizCount ?? this.quizCount,
      scanCount: scanCount ?? this.scanCount,
      computeBackendUrl: computeBackendUrl ?? this.computeBackendUrl,
      serverpodStatus: serverpodStatus ?? this.serverpodStatus,
    );
  }
}
