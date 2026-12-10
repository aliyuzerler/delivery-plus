import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

/**
 * Faz 5.5 (#229): one row per installed app the user allowed to receive pushes on — an Expo
 * push token identifies a specific app install on a specific device, so the same user can have
 * many (phone + tablet). Re-registering a token (idempotent upsert) refreshes its last-seen
 * time; a logout or an uninstall removes it (DELETE, or the provider's DeviceNotRegistered
 * verdict cleans it lazily).
 */
@Entity('device_tokens')
@Unique('UQ_device_tokens_token', ['token'])
@Index('IDX_device_tokens_user', ['userId'])
export class DeviceToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The user whose devices receive the push; from the JWT of the registering request. */
  @Column()
  userId!: string;

  /** Expo push token (ExponentPushToken[...]); unique — one row per install, whoever logs in. */
  @Column({ type: 'varchar', length: 255 })
  token!: string;

  /** The platform badge the push payload may want (ios / android / web). */
  @Column({ type: 'varchar', length: 16, nullable: true })
  platform?: string | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastSeenAt!: Date;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
