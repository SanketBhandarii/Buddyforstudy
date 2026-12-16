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

abstract class SavedScan
    implements _isc.SerializableModel, _isc.ProtocolSerialization {
  SavedScan._({
    this.id,
    required this.experienceId,
    required this.title,
    required this.subject,
    required this.storagePath,
    required this.mimeType,
    required this.createdAt,
  });

  factory SavedScan({
    int? id,
    required String experienceId,
    required String title,
    required String subject,
    required String storagePath,
    required String mimeType,
    required DateTime createdAt,
  }) = _SavedScanImpl;

  factory SavedScan.fromJson(Map<String, dynamic> jsonSerialization) {
    return SavedScan(
      id: jsonSerialization['id'] as int?,
      experienceId: jsonSerialization['experienceId'] as String,
      title: jsonSerialization['title'] as String,
      subject: jsonSerialization['subject'] as String,
      storagePath: jsonSerialization['storagePath'] as String,
      mimeType: jsonSerialization['mimeType'] as String,
      createdAt: _isc.DateTimeJsonExtension.fromJson(
        jsonSerialization['createdAt'],
      ),
    );
  }

  /// The database id, set if the object has been inserted into the
  /// database or if it has been fetched from the database. Otherwise,
  /// the id will be null.
  int? id;

  String experienceId;

  String title;

  String subject;

  String storagePath;

  String mimeType;

  DateTime createdAt;

  /// Returns a shallow copy of this [SavedScan]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
  SavedScan copyWith({
    int? id,
    String? experienceId,
    String? title,
    String? subject,
    String? storagePath,
    String? mimeType,
    DateTime? createdAt,
  });
  @override
  Map<String, dynamic> toJson() {
    return {
      '__className__': 'SavedScan',
      if (id != null) 'id': id,
      'experienceId': experienceId,
      'title': title,
      'subject': subject,
      'storagePath': storagePath,
      'mimeType': mimeType,
      'createdAt': createdAt.toJson(),
    };
  }

  @override
  Map<String, dynamic> toJsonForProtocol() {
    return {
      '__className__': 'SavedScan',
      if (id != null) 'id': id,
      'experienceId': experienceId,
      'title': title,
      'subject': subject,
      'storagePath': storagePath,
      'mimeType': mimeType,
      'createdAt': createdAt.toJson(),
    };
  }

  @override
  String toString() {
    return _isc.SerializationManager.encode(this);
  }
}

class _Undefined {}

class _SavedScanImpl extends SavedScan {
  _SavedScanImpl({
    int? id,
    required String experienceId,
    required String title,
    required String subject,
    required String storagePath,
    required String mimeType,
    required DateTime createdAt,
  }) : super._(
         id: id,
         experienceId: experienceId,
         title: title,
         subject: subject,
         storagePath: storagePath,
         mimeType: mimeType,
         createdAt: createdAt,
       );

  /// Returns a shallow copy of this [SavedScan]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
  @override
  SavedScan copyWith({
    Object? id = _Undefined,
    String? experienceId,
    String? title,
    String? subject,
    String? storagePath,
    String? mimeType,
    DateTime? createdAt,
  }) {
    return SavedScan(
      id: id is int? ? id : this.id,
      experienceId: experienceId ?? this.experienceId,
      title: title ?? this.title,
      subject: subject ?? this.subject,
      storagePath: storagePath ?? this.storagePath,
      mimeType: mimeType ?? this.mimeType,
      createdAt: createdAt ?? this.createdAt,
    );
  }
}
