import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Needs a PostgreSQL database with all migrations applied. Skipped when
// TEST_DATABASE_URL is unset.
const testDbUrl = process.env.TEST_DATABASE_URL;
const suite = testDbUrl ? describe : describe.skip;

suite('multi-role admin can delete other users comments', () => {
  type Db = typeof import('@whats-up-addis/database').prisma;
  let prisma: Db;
  let commentService: InstanceType<
    typeof import('../src/services/comment.service.js').CommentService
  >;
  let placeService: InstanceType<
    typeof import('../src/services/place.service.js').PlaceService
  >;
  let eventId: string;
  let placeId: string;

  const cleanup = async () => {
    await prisma.event.deleteMany({ where: { createdBy: 'mr-owner' } });
    await prisma.place.deleteMany({ where: { slug: 'mr-test-place' } });
    await prisma.user.deleteMany({ where: { id: { startsWith: 'mr-' } } });
    await prisma.category.deleteMany({ where: { slug: 'mr-test' } });
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    ({ prisma } = await import('@whats-up-addis/database'));
    const { CommentService } = await import(
      '../src/services/comment.service.js'
    );
    const { PlaceService } = await import('../src/services/place.service.js');
    commentService = new CommentService();
    placeService = new PlaceService();

    await cleanup();
    for (const id of ['mr-owner', 'mr-admin']) {
      await prisma.user.create({
        data: { id, email: `${id}@example.com`, name: id },
      });
    }
    const category = await prisma.category.create({
      data: { name: 'MR test', slug: 'mr-test' },
    });
    const event = await prisma.event.create({
      data: {
        title: 'MR event',
        description: 'd',
        startDate: new Date(Date.now() + 86_400_000),
        source: 'manual',
        categoryId: category.id,
        createdBy: 'mr-owner',
      },
    });
    eventId = event.id;
    const place = await prisma.place.create({
      data: {
        slug: 'mr-test-place',
        name: 'MR place',
        categoryId: category.id,
      },
    });
    placeId = place.id;
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it.each(['ADMIN,event-poster', 'event-poster,ADMIN'])(
    'admin with role "%s" deletes another user\'s event comment',
    async (role) => {
      const c = await prisma.comment.create({
        data: { content: 'x', eventId, userId: 'mr-owner' },
      });
      await commentService.deleteComment(c.id, 'mr-admin', role);
      expect(
        await prisma.comment.findUnique({ where: { id: c.id } })
      ).toBeNull();
    }
  );

  it.each(['ADMIN,event-poster', 'event-poster,ADMIN'])(
    'admin with role "%s" deletes another user\'s place comment',
    async (role) => {
      const c = await prisma.placeComment.create({
        data: { content: 'x', placeId, userId: 'mr-owner' },
      });
      await placeService.deletePlaceComment(c.id, 'mr-admin', role);
      expect(
        await prisma.placeComment.findUnique({ where: { id: c.id } })
      ).toBeNull();
    }
  );

  it('non-admin multi-role user cannot delete others comments', async () => {
    const c = await prisma.comment.create({
      data: { content: 'x', eventId, userId: 'mr-owner' },
    });
    await expect(
      commentService.deleteComment(c.id, 'mr-admin', 'event-poster,USER')
    ).rejects.toThrow(/own comments/);
    const p = await prisma.placeComment.create({
      data: { content: 'x', placeId, userId: 'mr-owner' },
    });
    await expect(
      placeService.deletePlaceComment(p.id, 'mr-admin', 'event-poster,USER')
    ).rejects.toThrow(/own comments/);
  });
});
