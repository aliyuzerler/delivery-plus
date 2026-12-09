import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrderStatusHistory } from '../entities/order-status-history.entity';

/** What the panel's timeline shows; raw rows, ascending by time. */
export type OrderTimelineEntry = OrderStatusHistory;

/**
 * Faz 3.1 / Order 360 (#217): reads the order's timeline. Writes happen in the same transaction
 * as the change itself (orders.repository), never here.
 */
@Injectable()
export class OrderStatusHistoryRepository {
  constructor(@InjectRepository(OrderStatusHistory) private readonly repo: Repository<OrderStatusHistory>) {}

  findByOrderId(orderId: string): Promise<OrderTimelineEntry[]> {
    return this.repo.find({ where: { orderId }, order: { createdAt: 'ASC', id: 'ASC' } });
  }
}
